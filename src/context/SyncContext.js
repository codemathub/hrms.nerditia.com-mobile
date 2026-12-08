import React, { createContext, useContext, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import api, { subscribeApiMutations } from '../api/client'
import { useAuth } from './AuthContext'

const SyncContext = createContext({
  syncState: { boot_id: null, seq: 0, domains: {} },
  localDomains: {},
  checkNow: () => {},
})

const URL_DOMAIN_RULES = [
  ['/attendance', ['attendance', 'reports']],
  ['/admin/attendance', ['attendance', 'reports']],
  ['/leaves', ['leaves', 'attendance', 'reports', 'notifications', 'users']],
  ['/missed-punch', ['missed_punch', 'attendance', 'reports', 'notifications']],
  ['/tasks', ['tasks', 'notifications']],
  ['/eod', ['eod']],
  ['/petty-cash', ['petty_cash', 'users', 'notifications']],
  ['/owner-expenses', ['owner_expenses']],
  ['/holidays', ['holidays', 'reports']],
  ['/users', ['users', 'reports']],
  ['/departments', ['users']],
  ['/designations', ['users']],
  ['/graphics', ['graphics']],
  ['/notifications', ['notifications']],
  ['/reports', ['reports']],
  ['/auth/profile', ['users']],
  ['/admin/settings', ['settings', 'reports', 'attendance']],
  ['/admin-settings', ['settings', 'reports', 'attendance']],
  ['/admin/hr-permissions', ['settings', 'users']],
]

function resolveDomainsFromUrl(url = '') {
  const clean = String(url).replace(/^https?:\/\/[^/]+/, '').replace(/^\/api/, '')
  for (const [prefix, domains] of URL_DOMAIN_RULES) {
    if (clean === prefix || clean.startsWith(prefix + '/') || clean.startsWith(prefix + '?')) {
      return domains
    }
  }
  return []
}

export function SyncProvider({ children }) {
  const { user } = useAuth()
  const [syncState, setSyncState] = useState({ boot_id: null, seq: 0, domains: {} })
  const [localDomains, setLocalDomains] = useState({})
  const inFlightRef = useRef(false)
  const appStateRef = useRef(AppState.currentState)

  const checkNow = async () => {
    if (!user?.user_id || inFlightRef.current) return
    if (appStateRef.current === 'background') return
    inFlightRef.current = true
    try {
      const res = await api.get('/sync/state', {
        params: { _t: Date.now() },
        headers: { 'Cache-Control': 'no-cache', Pragma: 'no-cache' },
      })
      if (res.data) {
        setSyncState((prev) => {
          const prevDomains = JSON.stringify(prev.domains || {})
          const nextDomains = JSON.stringify(res.data.domains || {})
          if (prev.seq === res.data.seq && prevDomains === nextDomains) return prev
          return res.data
        })
      }
    } catch {
      // Ignore transient network errors during background polling
    } finally {
      inFlightRef.current = false
    }
  }

  useEffect(() => {
    return subscribeApiMutations((url) => {
      const matched = resolveDomainsFromUrl(url)
      if (!matched.length) return
      setLocalDomains((prev) => {
        const next = { ...prev }
        for (const d of matched) {
          next[d] = (next[d] || 0) + 1
        }
        return next
      })
      checkNow()
    })
  }, [user?.user_id])

  useEffect(() => {
    if (!user?.user_id) {
      setSyncState({ boot_id: null, seq: 0, domains: {} })
      return undefined
    }

    checkNow()
    const timer = setInterval(checkNow, 8000)

    const sub = AppState.addEventListener('change', (nextState) => {
      appStateRef.current = nextState
      if (nextState === 'active') checkNow()
    })

    return () => {
      clearInterval(timer)
      sub.remove()
    }
  }, [user?.user_id])

  return (
    <SyncContext.Provider value={{ syncState, localDomains, checkNow }}>
      {children}
    </SyncContext.Provider>
  )
}

export function useSync() {
  return useContext(SyncContext)
}

/**
 * Automatically invokes `callback()` silently whenever any watched domain
 * changes on the server (from Web or Mobile) or locally on the device.
 */
export function useAutoRefresh(domains, callback, enabled = true) {
  const { syncState, localDomains } = useSync()
  const cbRef = useRef(callback)
  cbRef.current = callback

  const watchList = Array.isArray(domains) ? domains : [domains]
  const serverSig = watchList.map((d) => `${d}:${syncState.domains?.[d] || 0}`).join('|')
  const localSig = watchList.map((d) => `${d}:${localDomains?.[d] || 0}`).join('|')
  const bootId = syncState.boot_id || ''

  const lastServerSigRef = useRef(null)
  const lastLocalSigRef = useRef(null)
  const lastBootRef = useRef(bootId)
  const hasBootBaselineRef = useRef(Boolean(bootId))

  useEffect(() => {
    if (!enabled) return
    if (lastLocalSigRef.current === null) {
      lastLocalSigRef.current = localSig
    } else if (localSig !== lastLocalSigRef.current) {
      lastLocalSigRef.current = localSig
      cbRef.current?.()
    }
  }, [localSig, enabled])

  useEffect(() => {
    if (!enabled) return
    if (!bootId) {
      lastServerSigRef.current = serverSig
      return
    }
    if (!hasBootBaselineRef.current) {
      hasBootBaselineRef.current = true
      lastBootRef.current = bootId
      lastServerSigRef.current = serverSig
      return
    }
    if (serverSig !== lastServerSigRef.current) {
      lastServerSigRef.current = serverSig
      lastBootRef.current = bootId
      cbRef.current?.()
    }
  }, [serverSig, bootId, enabled])
}
