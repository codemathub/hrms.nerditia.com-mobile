import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import { getMobileNotificationTarget } from '../utils/notificationNav'

export default function NotificationScreen({ onBack, onNavigate }) {
  const { user, isAdmin, isHR } = useAuth()
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  useEffect(() => {
    fetchNotifications()
  }, [])

  useAutoRefresh(['notifications', 'leaves', 'tasks', 'missed_punch'], () => fetchNotifications(true))

  const fetchNotifications = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await api.get('/notifications')
      setNotifications(res.data || [])
    } catch (err) {
      console.warn('Notifications fetch error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  const handleMarkAllRead = async () => {
    if (!notifications.length) return
    try {
      await api.post('/notifications/dismiss-all')
      setNotifications([])
    } catch (err) {
      console.warn('Failed to mark all as read:', err.message)
    }
  }

  const handleOpenNotification = (item) => {
    if (item.is_read === 0) {
      api.post(`/notifications/${item.id}/read`).catch(() => {})
    }
    const target = getMobileNotificationTarget(item, {
      isAdmin,
      isHR,
      hrPermissions: user?.hr_permissions,
    })
    if (onNavigate && target.screen !== 'Notifications') {
      onNavigate(target.screen, target.params)
    }
  }

  const getIconName = (type = '') => {
    const t = String(type).toLowerCase()
    if (t.startsWith('task')) return 'checkbox-outline'
    if (t.startsWith('leave')) return 'calendar-outline'
    if (t.startsWith('missed_punch')) return 'alert-circle-outline'
    if (t.startsWith('petty_cash') || t.startsWith('expense')) return 'cash-outline'
    if (t.startsWith('eod')) return 'document-text-outline'
    if (t.startsWith('holiday')) return 'gift-outline'
    if (t.startsWith('break')) return 'cafe-outline'
    return 'notifications-outline'
  }

  const renderItem = ({ item }) => {
    const isUnread = item.is_read === 0
    return (
      <TouchableOpacity
        style={[styles.card, isUnread && styles.cardUnread]}
        activeOpacity={0.75}
        onPress={() => handleOpenNotification(item)}
      >
        <View style={styles.iconWrap}>
          <Ionicons
            name={getIconName(item.type)}
            size={22}
            color={isUnread ? '#4F46E5' : '#64748B'}
          />
        </View>
        <View style={styles.body}>
          <View style={styles.cardHeader}>
            <Text style={[styles.title, isUnread && styles.titleUnread]} numberOfLines={1}>
              {item.title}
            </Text>
          </View>
          <Text style={styles.msg}>{item.message}</Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 6 }}>
            <Text style={styles.time}>
              {item.created_at ? item.created_at.replace('T', ' ').substring(0, 16) : ''}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
              <Text style={{ fontSize: 11, fontWeight: '700', color: '#4F46E5' }}>Open</Text>
              <Ionicons name="chevron-forward" size={13} color="#4F46E5" />
            </View>
          </View>
        </View>
      </TouchableOpacity>
    )
  }

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Notifications</Text>
        {notifications.length > 0 ? (
          <TouchableOpacity
            style={styles.markAllBtn}
            onPress={handleMarkAllRead}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          >
            <Ionicons name="checkmark-done-outline" size={22} color="#4F46E5" />
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : (
        <FlatList
          data={notifications}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); fetchNotifications() }} />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="notifications-off-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyText}>You're all caught up!</Text>
            </View>
          }
        />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    padding: 6,
  },
  markAllBtn: {
    width: 40,
    alignItems: 'flex-end',
    padding: 6,
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  listContent: {
    padding: 16,
    paddingBottom: 32,
  },
  card: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardUnread: {
    borderColor: '#C7D2FE',
    backgroundColor: '#F8FAFF',
  },
  iconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  body: {
    flex: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  title: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
    flex: 1,
  },
  titleUnread: {
    fontWeight: '700',
    color: '#0F172A',
  },
  msg: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
  },
  time: {
    fontSize: 10,
    color: '#94A3B8',
    marginTop: 6,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyText: {
    marginTop: 12,
    fontSize: 14,
    color: '#94A3B8',
    fontWeight: '500',
  },
})
