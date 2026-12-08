import React, { createContext, useContext, useState, useEffect, useCallback } from 'react'
import * as SecureStore from 'expo-secure-store'
import api from '../api/client'
import { registerForPushNotificationsAsync } from '../services/notifications'

const AuthContext = createContext(null)

export const ROLES = {
  MASTER_ADMIN: 1,
  MANAGER: 2,
  HR: 3,
  TEAM_LEADER: 4,
  EMPLOYEE: 5,
  GRAPHIC_EXEC: 6,
  SOCIAL_EXEC: 7,
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [token, setToken] = useState(null)
  const [loading, setLoading] = useState(true)

  const restoreSession = useCallback(async () => {
    try {
      const savedToken = await SecureStore.getItemAsync('nerditia_token')
      if (savedToken) {
        setToken(savedToken)
        const res = await api.get('/auth/me')
        setUser(res.data)
        // Background push token registration
        registerForPushNotificationsAsync().catch(() => {})
      }
    } catch {
      await SecureStore.deleteItemAsync('nerditia_token').catch(() => {})
      setUser(null)
      setToken(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    restoreSession()
  }, [restoreSession])

  const login = async (login_user_name, password) => {
    const res = await api.post('/auth/login', {
      login_user_name,
      password,
      client_type: 'mobile',
    })
    const { access_token, user: loggedUser } = res.data
    if (access_token) {
      await SecureStore.setItemAsync('nerditia_token', access_token)
      setToken(access_token)
    }
    setUser(loggedUser)
    // Register push token for this user
    registerForPushNotificationsAsync().catch(() => {})
    return loggedUser
  }

  const logout = async () => {
    try {
      await api.post('/auth/logout')
    } catch {}
    await SecureStore.deleteItemAsync('nerditia_token').catch(() => {})
    setUser(null)
    setToken(null)
  }

  const refreshUser = async () => {
    try {
      const res = await api.get('/auth/me')
      setUser(res.data)
      return res.data
    } catch {
      return null
    }
  }

  const hasPermission = useCallback(
    (key, allowManager = false) => {
      const role = Number(user?.user_type)
      if (role === ROLES.MASTER_ADMIN) return true
      if (allowManager && role === ROLES.MANAGER) return true
      if (role === ROLES.HR) return Boolean(user?.hr_permissions?.[key])
      return false
    },
    [user]
  )

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        login,
        logout,
        refreshUser,
        hasPermission,
        isAdmin: Number(user?.user_type) === ROLES.MASTER_ADMIN,
        isHR: Number(user?.user_type) === ROLES.HR,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  return useContext(AuthContext)
}
