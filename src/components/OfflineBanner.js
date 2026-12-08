import React, { useEffect, useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { subscribeNetworkStatus } from '../api/client'

export default function OfflineBanner({ onRetry }) {
  const [isOffline, setIsOffline] = useState(false)

  useEffect(() => {
    return subscribeNetworkStatus((offline) => {
      setIsOffline(Boolean(offline))
    })
  }, [])

  if (!isOffline) return null

  return (
    <TouchableOpacity
      style={styles.banner}
      onPress={() => onRetry && onRetry()}
      activeOpacity={0.85}
    >
      <Ionicons name="cloud-offline-outline" size={16} color="#FFFFFF" />
      <Text style={styles.text}>Connection lost. Tap to retry.</Text>
      <Ionicons name="refresh" size={15} color="#FFFFFF" />
    </TouchableOpacity>
  )
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#DC2626',
    paddingTop: 38,
    paddingBottom: 8,
    paddingHorizontal: 14,
  },
  text: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
  },
})
