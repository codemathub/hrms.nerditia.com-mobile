import React, { useEffect, useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'

const CATEGORY_ORDER = [
  'Office & Policies',
  'Attendance',
  'Payroll & Users',
  'Analytics & Operations',
]

export default function HRPermissionsScreen({ onBack }) {
  const { isAdmin, refreshUser } = useAuth()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [permissions, setPermissions] = useState({})
  const [catalog, setCatalog] = useState([])

  useEffect(() => {
    if (!isAdmin) {
      setLoading(false)
      return
    }
    load()
  }, [isAdmin])

  const load = async () => {
    setLoading(true)
    try {
      const res = await api.get('/admin/hr-permissions')
      setPermissions(res.data?.permissions || {})
      setCatalog(res.data?.catalog || [])
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to load HR permissions.')
    } finally {
      setLoading(false)
    }
  }

  const applyPreset = (mode) => {
    const next = {}
    for (const item of catalog) {
      if (mode === 'all') next[item.key] = true
      else if (mode === 'readonly') {
        next[item.key] = [
          'view_other_attendance',
          'view_break_queue',
          'view_salary_report',
          'view_hr_performance',
          'view_eod_reports',
        ].includes(item.key)
      } else next[item.key] = Boolean(item.default)
    }
    setPermissions(next)
  }

  const handleSave = async () => {
    setSaving(true)
    try {
      const res = await api.put('/admin/hr-permissions', { permissions })
      setPermissions(res.data?.permissions || permissions)
      refreshUser().catch(() => {})
      Alert.alert('Saved', 'HR feature permissions updated successfully.')
    } catch (err) {
      Alert.alert('Save Failed', err.response?.data?.detail || 'Could not update HR permissions.')
    } finally {
      setSaving(false)
    }
  }

  if (!isAdmin) {
    return (
      <View style={styles.container}>
        <View style={styles.topBar}>
          <TouchableOpacity onPress={onBack} style={styles.backBtn}>
            <Ionicons name="arrow-back" size={24} color="#0F172A" />
          </TouchableOpacity>
          <Text style={styles.topBarTitle}>HR Access Control</Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.center}>
          <Text style={{ color: '#DC2626', fontWeight: '700' }}>Master Admin access required.</Text>
        </View>
      </View>
    )
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#4F46E5" />
        <Text style={{ marginTop: 10, color: '#64748B' }}>Loading HR Permissions...</Text>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <TouchableOpacity onPress={onBack} style={styles.backBtn}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>HR Access Control</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving} style={styles.saveTopBtn}>
          {saving ? (
            <ActivityIndicator size="small" color="#4F46E5" />
          ) : (
            <Text style={styles.saveTopText}>Save</Text>
          )}
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.presetRow}>
          <TouchableOpacity style={styles.presetBtn} onPress={() => applyPreset('default')}>
            <Text style={styles.presetText}>Default</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.presetBtn} onPress={() => applyPreset('readonly')}>
            <Text style={styles.presetText}>View-Only</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.presetBtn} onPress={() => applyPreset('all')}>
            <Text style={styles.presetText}>Enable All</Text>
          </TouchableOpacity>
        </View>

        {CATEGORY_ORDER.map((category) => {
          const items = catalog.filter((c) => c.category === category)
          if (!items.length) return null
          return (
            <View key={category} style={styles.card}>
              <Text style={styles.cardTitle}>{category}</Text>
              {items.map((item) => {
                const checked = Boolean(permissions[item.key])
                return (
                  <View key={item.key} style={styles.permRow}>
                    <View style={{ flex: 1, marginRight: 12 }}>
                      <Text style={styles.permLabel}>{item.label}</Text>
                      <Text style={styles.permDesc}>{item.description}</Text>
                    </View>
                    <Switch
                      value={checked}
                      onValueChange={(val) =>
                        setPermissions((prev) => ({ ...prev, [item.key]: val }))
                      }
                      trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                      thumbColor={checked ? '#4F46E5' : '#F8FAFC'}
                    />
                  </View>
                )
              })}
            </View>
          )
        })}

        <TouchableOpacity
          style={[styles.bigSaveBtn, saving && { opacity: 0.6 }]}
          onPress={handleSave}
          disabled={saving}
        >
          <Text style={styles.bigSaveText}>{saving ? 'Saving...' : 'Save HR Permissions'}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#F8FAFC' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 50,
    paddingBottom: 14,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: { padding: 6 },
  topBarTitle: { fontSize: 17, fontWeight: '800', color: '#0F172A' },
  saveTopBtn: { paddingHorizontal: 12, paddingVertical: 6 },
  saveTopText: { fontSize: 15, fontWeight: '700', color: '#4F46E5' },
  scrollContent: { padding: 16, paddingBottom: 40 },
  presetRow: { flexDirection: 'row', gap: 8, marginBottom: 14 },
  presetBtn: {
    flex: 1,
    backgroundColor: '#EEF2FF',
    paddingVertical: 9,
    borderRadius: 10,
    alignItems: 'center',
  },
  presetText: { fontSize: 12, fontWeight: '700', color: '#4F46E5' },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardTitle: { fontSize: 14, fontWeight: '800', color: '#0F172A', marginBottom: 10 },
  permRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  permLabel: { fontSize: 13.5, fontWeight: '700', color: '#1E293B' },
  permDesc: { fontSize: 11.5, color: '#64748B', marginTop: 2 },
  bigSaveBtn: {
    backgroundColor: '#4F46E5',
    borderRadius: 12,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 6,
  },
  bigSaveText: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
})
