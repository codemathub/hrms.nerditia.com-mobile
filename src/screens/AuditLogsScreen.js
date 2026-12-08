import React, { useCallback, useEffect, useState } from 'react'
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAutoRefresh } from '../context/SyncContext'
import { KeyboardScreenWrapper } from '../components/KeyboardModalOverlay'

const CATEGORIES = ['all', 'Attendance', 'Leaves', 'Office Settings', 'HR Permissions']

export default function AuditLogsScreen({ onBack }) {
  const [logs, setLogs] = useState([])
  const [category, setCategory] = useState('all')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)

  const load = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true)
      try {
        const res = await api.get('/admin/audit-logs', {
          params: { category, search: search.trim() || undefined },
        })
        setLogs(Array.isArray(res.data) ? res.data : [])
      } catch {
        // Handled cleanly
      } finally {
        if (!silent) setLoading(false)
        setRefreshing(false)
      }
    },
    [category, search]
  )

  useEffect(() => {
    load()
  }, [load])

  useAutoRefresh(['attendance', 'leaves', 'settings'], () => load(true))

  return (
    <KeyboardScreenWrapper style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Activity Log</Text>
        <View style={{ width: 36 }} />
      </View>

      <View style={styles.filterWrap}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search person or action..."
          value={search}
          onChangeText={setSearch}
        />
        <FlatList
          keyboardShouldPersistTaps="handled"
          horizontal
          showsHorizontalScrollIndicator={false}
          data={CATEGORIES}
          keyExtractor={(c) => c}
          contentContainerStyle={{ gap: 6, paddingTop: 8 }}
          renderItem={({ item }) => {
            const active = category === item
            return (
              <TouchableOpacity
                style={[styles.pill, active && styles.pillActive]}
                onPress={() => setCategory(item)}
              >
                <Text style={[styles.pillText, active && styles.pillTextActive]}>
                  {item === 'all' ? 'All' : item}
                </Text>
              </TouchableOpacity>
            )
          }}
        />
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : (
        <FlatList
          data={logs}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                load(true)
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.center}>
              <Text style={{ color: '#64748B', marginTop: 40 }}>No activity recorded yet.</Text>
            </View>
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardTop}>
                <Text style={styles.catBadge}>{item.category}</Text>
                <Text style={styles.timeText}>
                  {item.created_at ? item.created_at.replace('T', ' ').slice(0, 16) : ''}
                </Text>
              </View>
              <Text style={styles.summaryText}>{item.summary}</Text>
              <Text style={styles.actorText}>By {item.actor_name}</Text>
            </View>
          )}
        />
      )}
    </KeyboardScreenWrapper>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F5F7FA' },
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
  backBtn: { padding: 6 },
  topTitle: { fontSize: 17, fontWeight: '700', color: '#0F172A' },
  filterWrap: {
    backgroundColor: '#FFFFFF',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13.5,
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#E2E8F0',
  },
  pillActive: { backgroundColor: '#4F46E5' },
  pillText: { fontSize: 12, fontWeight: '700', color: '#334155' },
  pillTextActive: { color: '#FFFFFF' },
  listContent: { padding: 14, gap: 10 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  catBadge: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4F46E5',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  timeText: { fontSize: 11, color: '#64748B' },
  summaryText: { fontSize: 13, color: '#0F172A', fontWeight: '600', lineHeight: 18 },
  actorText: { fontSize: 11.5, color: '#64748B', marginTop: 4 },
})
