import axios from 'axios'
import * as SecureStore from 'expo-secure-store'

const IS_DEV = typeof __DEV__ !== 'undefined' && __DEV__

const ENV_API_URL = (process.env.EXPO_PUBLIC_API_URL || '').trim().replace(/\/$/, '')
const DEFAULT_URL = ENV_API_URL || 'https://hrms.nerditia.com/api'

export const getBaseUrl = () => DEFAULT_URL

const api = axios.create({
  baseURL: DEFAULT_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
})

const mutationListeners = new Set()
const networkListeners = new Set()
const MUTATING_METHODS = new Set(['post', 'put', 'patch', 'delete'])

export const subscribeApiMutations = (fn) => {
  mutationListeners.add(fn)
  return () => mutationListeners.delete(fn)
}

export const subscribeNetworkStatus = (fn) => {
  networkListeners.add(fn)
  return () => networkListeners.delete(fn)
}

const emitNetworkStatus = (isOffline) => {
  networkListeners.forEach((fn) => {
    try {
      fn(isOffline)
    } catch {}
  })
}

api.interceptors.request.use(
  async (config) => {
    config.baseURL = DEFAULT_URL
    try {
      const token = await SecureStore.getItemAsync('nerditia_token')
      if (token) {
        config.headers.Authorization = `Bearer ${token}`
      }
    } catch (e) {
      if (IS_DEV) {
        console.warn('Failed to get token from SecureStore', e)
      }
    }
    return config
  },
  (error) => Promise.reject(error)
)

export function getFriendlyErrorMessage(error, fallback = 'Something went wrong. Please try again.') {
  if (!error) return fallback
  if (!error.response) {
    if (error.code === 'ECONNABORTED' || String(error.message || '').toLowerCase().includes('timeout')) {
      return 'The request took too long. Please check your internet connection and try again.'
    }
    return 'Unable to connect right now. Please check your internet connection and try again.'
  }
  const status = error.response.status
  const rawDetail = error.response?.data?.detail
  if (typeof rawDetail === 'string' && rawDetail.trim()) {
    if (/internal server error/i.test(rawDetail)) {
      return 'Something went wrong on our side. Please try again in a moment.'
    }
    return rawDetail.trim()
  }
  if (Array.isArray(rawDetail) && rawDetail.length > 0) {
    const first = rawDetail[0]
    if (first?.msg) {
      return String(first.msg).replace(/^Value error,\s*/i, '')
    }
    return 'Please check your entered details and try again.'
  }
  if (status === 401) return 'Invalid credentials or your session has expired. Please sign in again.'
  if (status === 403) return 'You do not have permission to perform this action.'
  if (status === 404) return 'The requested record could not be found.'
  if (status >= 500) return 'Something went wrong on our side. Please try again in a moment.'
  return fallback
}

api.interceptors.response.use(
  (response) => {
    emitNetworkStatus(false)
    const method = String(response.config?.method || '').toLowerCase()
    if (MUTATING_METHODS.has(method)) {
      const url = response.config?.url || ''
      mutationListeners.forEach((fn) => {
        try {
          fn(url)
        } catch {}
      })
    }
    return response
  },
  (error) => {
    emitNetworkStatus(!error.response)
    const friendly = getFriendlyErrorMessage(error)
    error.userMessage = friendly
    error.message = friendly
    if (error.response?.data && typeof error.response.data === 'object' && Array.isArray(error.response.data.detail)) {
      error.response.data.detail = friendly
    }
    return Promise.reject(error)
  }
)

const inFlightMutations = new Map()
for (const method of ['post', 'put', 'patch', 'delete']) {
  const orig = api[method].bind(api)
  api[method] = (url, data, config) => {
    const isForm = typeof FormData !== 'undefined' && data instanceof FormData
    if (isForm || config?.allowDuplicate) {
      return orig(url, data, config)
    }
    let bodySig = ''
    try {
      bodySig = data !== undefined ? JSON.stringify(data) : ''
    } catch {}
    const key = `${method}:${url}:${bodySig}`
    if (inFlightMutations.has(key)) {
      return inFlightMutations.get(key)
    }
    const req = orig(url, data, config).finally(() => {
      inFlightMutations.delete(key)
    })
    inFlightMutations.set(key, req)
    return req
  }
}

export default api
