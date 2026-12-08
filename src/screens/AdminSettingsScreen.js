import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Switch,
  ActivityIndicator,
  Alert,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as Location from 'expo-location'
import api from '../api/client'
import { TimePickerField } from '../components/TimePickerModal'
import { KeyboardScreenWrapper } from '../components/KeyboardModalOverlay'

const RADIUS_OPTIONS = [10, 25, 50, 100, 250, 500]

export default function AdminSettingsScreen({ onBack }) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [activeTab, setActiveTab] = useState('shift') // 'shift' | 'half_day' | 'location'
  const [calibratingGps, setCalibratingGps] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [searching, setSearching] = useState(false)
  const [searchResults, setSearchResults] = useState([])

  const [form, setForm] = useState({
    check_in_time: '09:30',
    check_out_time: '18:30',
    grace_minutes: '10',
    total_productive_hours: '8.0',
    break_unlock_mode: 'after_hours',
    break_min_worked_hours: '4.0',
    break_unlock_time: '13:45',
    lunch_minutes: '30',
    power1_minutes: '15',
    power2_minutes: '15',
    ot_buffer_hours: '1.0',
    missed_punch_max_free: '3',
    missed_punch_penalty_hours: '4.0',
    week_off_days: '5,6',
    half_first_work_hours: '4.0',
    half_first_start_time: '09:30',
    half_first_end_time: '13:30',
    half_first_allowed_breaks: '',
    half_second_work_hours: '4.0',
    half_second_start_time: '14:00',
    half_second_end_time: '18:30',
    half_second_allowed_breaks: 'power2',
    half_day_ot_buffer_hours: '1.0',
    short_leave_ot_buffer_hours: '1.0',
    short_leave_can_cover: false,
    short_leave_max_hours: '2.0',
    short_leave_first_window_hours: '2.0',
    short_leave_last_window_hours: '2.0',
    short_leave_allow_mid_shift: false,
    short_leave_monthly_limit: '0',
    geofence_enabled: true,
    office_name: 'Nerditia HQ',
    office_latitude: '',
    office_longitude: '',
    office_radius_meters: 100,
  })

  useEffect(() => {
    fetchSettings()
  }, [])

  const fetchSettings = async () => {
    setLoading(true)
    try {
      const res = await api.get('/admin/settings')
      if (res.data) {
        setForm({
          check_in_time: res.data.check_in_time || '09:30',
          check_out_time: res.data.check_out_time || '18:30',
          grace_minutes: String(res.data.grace_minutes ?? 10),
          total_productive_hours: String(res.data.total_productive_hours ?? 8.0),
          break_unlock_mode: res.data.break_unlock_mode || 'after_hours',
          break_min_worked_hours: String(res.data.break_min_worked_hours ?? 4.0),
          break_unlock_time: res.data.break_unlock_time || '13:45',
          lunch_minutes: String(res.data.lunch_minutes ?? 30),
          power1_minutes: String(res.data.power1_minutes ?? 15),
          power2_minutes: String(res.data.power2_minutes ?? 15),
          ot_buffer_hours: String(res.data.ot_buffer_hours ?? 1.0),
          missed_punch_max_free: String(res.data.missed_punch_max_free ?? 3),
          missed_punch_penalty_hours: String(res.data.missed_punch_penalty_hours ?? 4.0),
          week_off_days: res.data.week_off_days ?? '5,6',
          half_first_work_hours: String(res.data.half_first_work_hours ?? 4.0),
          half_first_start_time: res.data.half_first_start_time || '09:30',
          half_first_end_time: res.data.half_first_end_time || '13:30',
          half_first_allowed_breaks: res.data.half_first_allowed_breaks ?? '',
          half_second_work_hours: String(res.data.half_second_work_hours ?? 4.0),
          half_second_start_time: res.data.half_second_start_time || '14:00',
          half_second_end_time: res.data.half_second_end_time || '18:30',
          half_second_allowed_breaks: res.data.half_second_allowed_breaks ?? 'power2',
          half_day_ot_buffer_hours: String(res.data.half_day_ot_buffer_hours ?? 1.0),
          short_leave_ot_buffer_hours: String(res.data.short_leave_ot_buffer_hours ?? 1.0),
          short_leave_can_cover: Boolean(res.data.short_leave_can_cover ?? false),
          short_leave_max_hours: String(res.data.short_leave_max_hours ?? 2.0),
          short_leave_first_window_hours: String(res.data.short_leave_first_window_hours ?? 2.0),
          short_leave_last_window_hours: String(res.data.short_leave_last_window_hours ?? 2.0),
          short_leave_allow_mid_shift: Boolean(res.data.short_leave_allow_mid_shift ?? false),
          short_leave_monthly_limit: String(res.data.short_leave_monthly_limit ?? 0),
          geofence_enabled: Boolean(res.data.geofence_enabled ?? true),
          office_name: res.data.office_name || 'Nerditia HQ',
          office_latitude:
            res.data.office_latitude !== null && res.data.office_latitude !== undefined
              ? String(res.data.office_latitude)
              : '',
          office_longitude:
            res.data.office_longitude !== null && res.data.office_longitude !== undefined
              ? String(res.data.office_longitude)
              : '',
          office_radius_meters: res.data.office_radius_meters ?? 100,
        })
      }
    } catch (err) {
      const msg = err.response?.status === 403
        ? 'Office Settings is restricted to Master Admin or authorized HR.'
        : (err.response?.data?.detail || 'Failed to load settings.')
      Alert.alert('Office Settings', msg)
    } finally {
      setLoading(false)
    }
  }

  const handleUseCurrentGps = async () => {
    setCalibratingGps(true)
    try {
      const { status } = await Location.requestForegroundPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('GPS Required', 'Please enable location permissions in device settings.')
        return
      }

      const loc = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Highest,
      })

      const lat = loc.coords.latitude
      const lon = loc.coords.longitude
      let resolvedAddress = ''

      try {
        const rev = await api.get('/admin/settings/reverse-geocode', {
          params: { lat, lon },
        })
        if (rev.data?.location_name) {
          resolvedAddress = rev.data.location_name
        }
      } catch {
        // Fallback
        const rev = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon })
        if (rev && rev.length > 0) {
          const item = rev[0]
          resolvedAddress = [item.name, item.street, item.city, item.region]
            .filter((p) => p && !/[\u0900-\u097F]/.test(p))
            .join(', ')
        }
      }

      setForm((prev) => ({
        ...prev,
        office_latitude: String(lat),
        office_longitude: String(lon),
        office_name: resolvedAddress ? resolvedAddress.slice(0, 80) : prev.office_name,
      }))

      const accM = loc.coords.accuracy ? Math.round(loc.coords.accuracy) : null
      Alert.alert(
        'GPS Captured',
        `Coordinates set to:\nLat: ${lat}\nLon: ${lon}${accM ? `\nAccuracy: ±${accM}m` : ''}`
      )
    } catch (err) {
      Alert.alert('GPS Error', err.message || 'Could not acquire GPS position.')
    } finally {
      setCalibratingGps(false)
    }
  }

  const handleSearchAddress = async () => {
    if (!searchQuery.trim() || searchQuery.trim().length < 2) {
      Alert.alert('Enter Location', 'Please enter at least 2 characters to search.')
      return
    }
    setSearching(true)
    try {
      const res = await api.get('/admin/settings/search-location', {
        params: { q: searchQuery.trim() },
      })
      const list = Array.isArray(res.data) ? res.data : res.data?.results || []
      setSearchResults(list)
      if (!list.length) {
        Alert.alert('No Results', 'No locations matched the search query.')
      }
    } catch (err) {
      Alert.alert('Search Error', err.response?.data?.detail || 'Failed to search location.')
    } finally {
      setSearching(false)
    }
  }

  const handleSelectSearchResult = (item) => {
    const lat = item.latitude ?? item.lat
    const lon = item.longitude ?? item.lon
    setForm((prev) => ({
      ...prev,
      office_latitude: lat !== undefined && lat !== null ? String(lat) : prev.office_latitude,
      office_longitude: lon !== undefined && lon !== null ? String(lon) : prev.office_longitude,
      office_name: item.name || item.display_name?.slice(0, 80) || prev.office_name,
    }))
    setSearchResults([])
    setSearchQuery('')
  }

  const lunchNum = parseInt(form.lunch_minutes, 10)
  const p1Num = parseInt(form.power1_minutes, 10)
  const p2Num = parseInt(form.power2_minutes, 10)
  const hasValidBreaks =
    !Number.isNaN(lunchNum) && !Number.isNaN(p1Num) && !Number.isNaN(p2Num) && lunchNum >= 0 && p1Num >= 0 && p2Num >= 0
  const totalBreakMins =
    (Number.isNaN(lunchNum) ? 0 : lunchNum) +
    (Number.isNaN(p1Num) ? 0 : p1Num) +
    (Number.isNaN(p2Num) ? 0 : p2Num)
  const isBreakTotalValid = hasValidBreaks && totalBreakMins === 60

  const parseBreakSet = (csv) =>
    new Set(
      String(csv || '')
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter((s) => ['lunch', 'power1', 'power2'].includes(s))
    )

  const toggleHalfBreak = (field, slotKey) => {
    setForm((prev) => {
      const s = parseBreakSet(prev[field])
      if (s.has(slotKey)) s.delete(slotKey)
      else s.add(slotKey)
      const ordered = ['lunch', 'power1', 'power2'].filter((k) => s.has(k))
      return { ...prev, [field]: ordered.join(',') }
    })
  }

  const handleSave = async () => {
    if (!isBreakTotalValid) {
      Alert.alert(
        'Invalid Break Total',
        `Total break duration across Lunch + Power 1 + Power 2 must be exactly 60 minutes (currently ${totalBreakMins}m).`
      )
      return
    }
    setSaving(true)
    try {
      const otBuf = parseFloat(form.ot_buffer_hours)
      const payload = {
        check_in_time: form.check_in_time,
        check_out_time: form.check_out_time,
        grace_minutes: Number.isNaN(parseInt(form.grace_minutes, 10)) ? 10 : parseInt(form.grace_minutes, 10),
        total_productive_hours: parseFloat(form.total_productive_hours) || 8.0,
        break_unlock_mode: form.break_unlock_mode,
        break_min_worked_hours: parseFloat(form.break_min_worked_hours) || 4.0,
        break_unlock_time: form.break_unlock_time,
        lunch_minutes: lunchNum,
        power1_minutes: p1Num,
        power2_minutes: p2Num,
        ot_buffer_hours: Number.isNaN(otBuf) ? 1.0 : otBuf,
        missed_punch_max_free: parseInt(form.missed_punch_max_free, 10) || 3,
        missed_punch_penalty_hours: parseFloat(form.missed_punch_penalty_hours) || 4.0,
        week_off_days: form.week_off_days || '5,6',
        half_first_work_hours: parseFloat(form.half_first_work_hours) || 4.0,
        half_first_start_time: form.half_first_start_time || '09:30',
        half_first_end_time: form.half_first_end_time || '13:30',
        half_first_allowed_breaks: form.half_first_allowed_breaks || '',
        half_second_work_hours: parseFloat(form.half_second_work_hours) || 4.0,
        half_second_start_time: form.half_second_start_time || '14:00',
        half_second_end_time: form.half_second_end_time || '18:30',
        half_second_allowed_breaks: form.half_second_allowed_breaks || '',
        half_day_ot_buffer_hours: Number.isNaN(parseFloat(form.half_day_ot_buffer_hours)) ? 1.0 : parseFloat(form.half_day_ot_buffer_hours),
        short_leave_ot_buffer_hours: Number.isNaN(parseFloat(form.short_leave_ot_buffer_hours)) ? 1.0 : parseFloat(form.short_leave_ot_buffer_hours),
        short_leave_can_cover: Boolean(form.short_leave_can_cover),
        short_leave_max_hours: Number.isNaN(parseFloat(form.short_leave_max_hours)) ? 2.0 : parseFloat(form.short_leave_max_hours),
        short_leave_first_window_hours: Number.isNaN(parseFloat(form.short_leave_first_window_hours)) ? 2.0 : parseFloat(form.short_leave_first_window_hours),
        short_leave_last_window_hours: Number.isNaN(parseFloat(form.short_leave_last_window_hours)) ? 2.0 : parseFloat(form.short_leave_last_window_hours),
        short_leave_allow_mid_shift: Boolean(form.short_leave_allow_mid_shift),
        short_leave_monthly_limit: parseInt(form.short_leave_monthly_limit, 10) || 0,
        geofence_enabled: Boolean(form.geofence_enabled),
        office_name: form.office_name,
        office_latitude: form.office_latitude !== '' ? parseFloat(form.office_latitude) : null,
        office_longitude: form.office_longitude !== '' ? parseFloat(form.office_longitude) : null,
        office_radius_meters: parseFloat(form.office_radius_meters) || 100,
      }

      await api.put('/admin/settings', payload)
      Alert.alert('Settings Saved', 'Office & attendance configuration updated successfully.')
    } catch (err) {
      Alert.alert('Save Failed', err.response?.data?.detail || 'Could not save settings.')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#4F46E5" />
        <Text style={styles.loadingText}>Loading Office Settings...</Text>
      </View>
    )
  }

  return (
    <KeyboardScreenWrapper style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>Office & Geofence Settings</Text>
        <TouchableOpacity style={styles.saveTopBtn} onPress={handleSave} disabled={saving}>
          {saving ? (
            <ActivityIndicator size="small" color="#4F46E5" />
          ) : (
            <Text style={styles.saveTopBtnText}>Save</Text>
          )}
        </TouchableOpacity>
      </View>

      <View style={{ backgroundColor: '#FFFFFF', paddingHorizontal: 16, paddingBottom: 10, borderBottomWidth: 1, borderBottomColor: '#E2E8F0' }}>
        <View style={[styles.modeTabsRow, { flexWrap: 'wrap' }]}>
          {[
            { id: 'shift', label: 'Shift & Breaks' },
            { id: 'half_day', label: 'Half-Day' },
            { id: 'short_leave', label: 'Short Leave' },
            { id: 'location', label: 'Geofence' },
          ].map((t) => {
            const active = activeTab === t.id
            return (
              <TouchableOpacity
                key={t.id}
                style={[styles.modeTab, active && styles.modeTabActive]}
                onPress={() => setActiveTab(t.id)}
                activeOpacity={0.8}
              >
                <Text style={[styles.modeTabText, active && styles.modeTabTextActive]}>{t.label}</Text>
              </TouchableOpacity>
            )
          })}
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Section 1: Office Location & Geofence */}
        {activeTab === 'location' && (
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionIconWrap, { backgroundColor: '#EEF2FF' }]}>
              <Ionicons name="location" size={20} color="#4F46E5" />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.sectionTitle}>Office Location & Geofence</Text>
              <Text style={styles.sectionSub}>Configure office coordinates and punch boundary</Text>
            </View>
          </View>

          {/* Geofence Toggle */}
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, marginRight: 12 }}>
              <Text style={styles.toggleLabel}>Geofence Verification</Text>
              <Text style={styles.toggleSub}>
                {form.geofence_enabled
                  ? 'Active: Staff must be within office radius to Mark IN.'
                  : 'Disabled: Staff can Mark IN from anywhere.'}
              </Text>
            </View>
            <Switch
              value={form.geofence_enabled}
              onValueChange={(val) => setForm((p) => ({ ...p, geofence_enabled: val }))}
              trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
              thumbColor={form.geofence_enabled ? '#4F46E5' : '#F8FAFC'}
            />
          </View>

          {/* Search Office Address */}
          <Text style={styles.inputLabel}>Search Address / Landmark</Text>
          <View style={styles.searchRow}>
            <TextInput
              style={styles.searchInput}
              placeholder="e.g. Nerditia Technologies, Mohali"
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholderTextColor="#94A3B8"
            />
            <TouchableOpacity
              style={styles.searchBtn}
              onPress={handleSearchAddress}
              disabled={searching}
            >
              {searching ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text style={styles.searchBtnText}>Search</Text>
              )}
            </TouchableOpacity>
          </View>

          {/* Search Results Dropdown */}
          {searchResults.length > 0 && (
            <View style={styles.searchResultsBox}>
              {searchResults.map((item, idx) => (
                <TouchableOpacity
                  key={idx}
                  style={styles.searchResultItem}
                  onPress={() => handleSelectSearchResult(item)}
                >
                  <Ionicons name="pin-outline" size={16} color="#4F46E5" />
                  <Text style={styles.searchResultText} numberOfLines={2}>
                    {item.name || item.display_name}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* 1-Tap Phone GPS Calibration */}
          <TouchableOpacity
            style={styles.gpsCalibrateBtn}
            onPress={handleUseCurrentGps}
            disabled={calibratingGps}
            activeOpacity={0.8}
          >
            {calibratingGps ? (
              <ActivityIndicator size="small" color="#4F46E5" />
            ) : (
              <>
                <Ionicons name="navigate-circle" size={20} color="#4F46E5" style={{ marginRight: 6 }} />
                <Text style={styles.gpsCalibrateBtnText}>Use Current Phone Satellite GPS</Text>
              </>
            )}
          </TouchableOpacity>

          {/* Office Name / Label */}
          <Text style={styles.inputLabel}>Office Name / Label</Text>
          <TextInput
            style={styles.input}
            value={form.office_name}
            onChangeText={(t) => setForm((p) => ({ ...p, office_name: t }))}
            placeholder="Office Name"
            placeholderTextColor="#94A3B8"
          />

          {/* Lat & Long in 2 columns */}
          <View style={styles.rowTwo}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.inputLabel}>Latitude</Text>
              <TextInput
                style={styles.input}
                value={form.office_latitude}
                onChangeText={(t) => setForm((p) => ({ ...p, office_latitude: t }))}
                keyboardType="numeric"
                placeholder="28.605676"
                placeholderTextColor="#94A3B8"
              />
            </View>
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.inputLabel}>Longitude</Text>
              <TextInput
                style={styles.input}
                value={form.office_longitude}
                onChangeText={(t) => setForm((p) => ({ ...p, office_longitude: t }))}
                keyboardType="numeric"
                placeholder="77.454304"
                placeholderTextColor="#94A3B8"
              />
            </View>
          </View>

          {/* Geofence Radius Picker */}
          <Text style={styles.inputLabel}>Punch Geofence Radius</Text>
          <View style={styles.radiusPillsRow}>
            {RADIUS_OPTIONS.map((r) => {
              const active = Number(form.office_radius_meters) === r
              return (
                <TouchableOpacity
                  key={r}
                  style={[styles.radiusPill, active && styles.radiusPillActive]}
                  onPress={() => setForm((p) => ({ ...p, office_radius_meters: r }))}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.radiusPillText, active && styles.radiusPillTextActive]}>
                    {r}m
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
        </View>
        )}

        {/* Section 2: Shift Timings & Hours */}
        {activeTab === 'shift' && (
        <>
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionIconWrap, { backgroundColor: '#ECFDF5' }]}>
              <Ionicons name="time" size={20} color="#10B981" />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.sectionTitle}>Shift Timings & Targets</Text>
              <Text style={styles.sectionSub}>Standard working shift hours and grace policy</Text>
            </View>
          </View>

          <View style={styles.rowTwo}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.inputLabel}>Check-In Time</Text>
              <TimePickerField
                value={form.check_in_time}
                placeholder="09:30"
                title="Check-In Time (24-Hour)"
                onChange={(t) => setForm((p) => ({ ...p, check_in_time: t }))}
                style={{ marginBottom: 0 }}
              />
            </View>
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.inputLabel}>Check-Out Time</Text>
              <TimePickerField
                value={form.check_out_time}
                placeholder="18:30"
                title="Check-Out Time (24-Hour)"
                onChange={(t) => setForm((p) => ({ ...p, check_out_time: t }))}
                style={{ marginBottom: 0 }}
              />
            </View>
          </View>

          <View style={styles.rowTwo}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.inputLabel}>Grace Time (Mins)</Text>
              <TextInput
                style={styles.input}
                value={form.grace_minutes}
                onChangeText={(t) => setForm((p) => ({ ...p, grace_minutes: t }))}
                keyboardType="numeric"
                placeholder="10"
                placeholderTextColor="#94A3B8"
              />
            </View>
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.inputLabel}>Target Hours / Day</Text>
              <TextInput
                style={styles.input}
                value={form.total_productive_hours}
                onChangeText={(t) => setForm((p) => ({ ...p, total_productive_hours: t }))}
                keyboardType="numeric"
                placeholder="8.0"
                placeholderTextColor="#94A3B8"
              />
            </View>
          </View>

          <Text style={styles.inputLabel}>OT Buffer (Hours before OT starts)</Text>
          <TextInput
            style={styles.input}
            value={form.ot_buffer_hours}
            onChangeText={(t) => setForm((p) => ({ ...p, ot_buffer_hours: t }))}
            keyboardType="numeric"
            placeholder="1.0"
            placeholderTextColor="#94A3B8"
          />

          <View style={styles.rowTwo}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.inputLabel}>Free Missed Warnings / Mo</Text>
              <TextInput
                style={styles.input}
                value={form.missed_punch_max_free}
                onChangeText={(t) => setForm((p) => ({ ...p, missed_punch_max_free: t }))}
                keyboardType="numeric"
                placeholder="3"
                placeholderTextColor="#94A3B8"
              />
            </View>
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.inputLabel}>4th Strike Penalty (Hrs)</Text>
              <TextInput
                style={styles.input}
                value={form.missed_punch_penalty_hours}
                onChangeText={(t) => setForm((p) => ({ ...p, missed_punch_penalty_hours: t }))}
                keyboardType="numeric"
                placeholder="4.0"
                placeholderTextColor="#94A3B8"
              />
            </View>
          </View>

          <Text style={styles.inputLabel}>Weekly Off Days (Paid)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
            {[
              { id: '0', label: 'Mon' },
              { id: '1', label: 'Tue' },
              { id: '2', label: 'Wed' },
              { id: '3', label: 'Thu' },
              { id: '4', label: 'Fri' },
              { id: '5', label: 'Sat' },
              { id: '6', label: 'Sun' },
            ].map((dayOpt) => {
              const selectedSet = new Set(
                String(form.week_off_days || '')
                  .split(',')
                  .map((s) => s.trim())
                  .filter((s) => s !== '' && s !== 'none')
              )
              const active = selectedSet.has(dayOpt.id)
              return (
                <TouchableOpacity
                  key={dayOpt.id}
                  onPress={() => {
                    if (active) selectedSet.delete(dayOpt.id)
                    else selectedSet.add(dayOpt.id)
                    const next = Array.from(selectedSet).sort().join(',') || 'none'
                    setForm((p) => ({ ...p, week_off_days: next }))
                  }}
                  style={[
                    styles.modeTab,
                    { flex: 0, paddingHorizontal: 12, paddingVertical: 8 },
                    active && styles.modeTabActive,
                  ]}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modeTabText, active && styles.modeTabTextActive]}>
                    {dayOpt.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
        </View>

        {/* Section 3: Break Timing Rules */}
        <View style={styles.sectionCard}>
          <View style={styles.sectionHeader}>
            <View style={[styles.sectionIconWrap, { backgroundColor: '#FEF3C7' }]}>
              <Ionicons name="cafe" size={20} color="#D97706" />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.sectionTitle}>Break Timing Rules</Text>
              <Text style={styles.sectionSub}>Break unlock conditions and allowed durations</Text>
            </View>
          </View>

          {/* Mode Selector */}
          <Text style={styles.inputLabel}>Break Unlock Mode</Text>
          <View style={styles.modeTabsRow}>
            {[
              { id: 'after_hours', label: 'After X Hours' },
              { id: 'fixed_time', label: 'Fixed Time' },
              { id: 'anytime', label: 'Anytime' },
            ].map((m) => {
              const active = form.break_unlock_mode === m.id
              return (
                <TouchableOpacity
                  key={m.id}
                  style={[styles.modeTab, active && styles.modeTabActive]}
                  onPress={() => setForm((p) => ({ ...p, break_unlock_mode: m.id }))}
                  activeOpacity={0.8}
                >
                  <Text style={[styles.modeTabText, active && styles.modeTabTextActive]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>

          {form.break_unlock_mode === 'after_hours' && (
            <>
              <Text style={styles.inputLabel}>Min Hours Worked to Unlock</Text>
              <TextInput
                style={styles.input}
                value={form.break_min_worked_hours}
                onChangeText={(t) => setForm((p) => ({ ...p, break_min_worked_hours: t }))}
                keyboardType="numeric"
                placeholder="4.0"
                placeholderTextColor="#94A3B8"
              />
            </>
          )}

          {form.break_unlock_mode === 'fixed_time' && (
            <>
              <Text style={styles.inputLabel}>Fixed Unlock Time (HH:MM)</Text>
              <TimePickerField
                value={form.break_unlock_time}
                placeholder="13:45"
                title="Fixed Unlock Time (24-Hour)"
                onChange={(t) => setForm((p) => ({ ...p, break_unlock_time: t }))}
              />
            </>
          )}

          {/* Break Durations */}
          <View style={styles.rowTwo}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <Text style={styles.inputLabel}>Lunch (Mins)</Text>
              <TextInput
                style={styles.input}
                value={form.lunch_minutes}
                onChangeText={(t) => setForm((p) => ({ ...p, lunch_minutes: t }))}
                keyboardType="numeric"
                placeholder="30"
                placeholderTextColor="#94A3B8"
              />
            </View>
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={styles.inputLabel}>Power 1 (Mins)</Text>
              <TextInput
                style={styles.input}
                value={form.power1_minutes}
                onChangeText={(t) => setForm((p) => ({ ...p, power1_minutes: t }))}
                keyboardType="numeric"
                placeholder="15"
                placeholderTextColor="#94A3B8"
              />
            </View>
          </View>

          <Text style={styles.inputLabel}>Power 2 (Mins)</Text>
          <TextInput
            style={styles.input}
            value={form.power2_minutes}
            onChangeText={(t) => setForm((p) => ({ ...p, power2_minutes: t }))}
            keyboardType="numeric"
            placeholder="15"
            placeholderTextColor="#94A3B8"
          />

          <View
            style={{
              marginTop: 10,
              padding: 10,
              borderRadius: 8,
              borderWidth: 1,
              backgroundColor: isBreakTotalValid ? '#ECFDF5' : '#FEF2F2',
              borderColor: isBreakTotalValid ? '#A7F3D0' : '#FECACA',
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: '700',
                color: isBreakTotalValid ? '#047857' : '#B91C1C',
              }}
            >
              {isBreakTotalValid
                ? `✓ Total Break Pool: ${totalBreakMins} / 60 mins`
                : `Total Break Pool: ${totalBreakMins} / 60 mins — Must be exactly 60 mins (neither less nor more).`}
            </Text>
          </View>
        </View>
        </>
        )}

        {/* Half-Day Rules Tab */}
        {activeTab === 'half_day' && (
          <>
            {[
              {
                title: '1st Half Working Shift (Morning Duty)',
                subtitle: 'Employee works Morning & takes 2nd Half Off',
                hoursField: 'half_first_work_hours',
                startField: 'half_first_start_time',
                endField: 'half_first_end_time',
                breaksField: 'half_first_allowed_breaks',
                bg: '#FEF3C7',
                color: '#D97706',
                icon: 'sunny',
              },
              {
                title: '2nd Half Working Shift (Afternoon Duty)',
                subtitle: 'Employee takes 1st Half Off & works Afternoon',
                hoursField: 'half_second_work_hours',
                startField: 'half_second_start_time',
                endField: 'half_second_end_time',
                breaksField: 'half_second_allowed_breaks',
                bg: '#E0F2FE',
                color: '#0284C7',
                icon: 'partly-sunny',
              },
            ].map((cfg) => {
              const brkSet = parseBreakSet(form[cfg.breaksField])
              return (
                <View key={cfg.hoursField} style={styles.sectionCard}>
                  <View style={styles.sectionHeader}>
                    <View style={[styles.sectionIconWrap, { backgroundColor: cfg.bg }]}>
                      <Ionicons name={cfg.icon} size={20} color={cfg.color} />
                    </View>
                    <View style={{ flex: 1, marginLeft: 10 }}>
                      <Text style={styles.sectionTitle}>{cfg.title}</Text>
                      <Text style={styles.sectionSub}>{cfg.subtitle}</Text>
                    </View>
                  </View>

                  <View style={styles.rowTwo}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.inputLabel}>Work From (HH:MM)</Text>
                      <TimePickerField
                        value={form[cfg.startField]}
                        placeholder="09:30"
                        title="Half-Day Work From (24-Hour)"
                        onChange={(t) => setForm((p) => ({ ...p, [cfg.startField]: t }))}
                      />
                    </View>
                    <View style={{ flex: 1, marginLeft: 8 }}>
                      <Text style={styles.inputLabel}>Work To (HH:MM)</Text>
                      <TimePickerField
                        value={form[cfg.endField]}
                        placeholder="13:30"
                        title="Half-Day Work To (24-Hour)"
                        onChange={(t) => setForm((p) => ({ ...p, [cfg.endField]: t }))}
                      />
                    </View>
                  </View>

                  <Text style={styles.inputLabel}>Required Real Work Hours</Text>
                  <TextInput
                    style={styles.input}
                    value={form[cfg.hoursField]}
                    onChangeText={(t) => setForm((p) => ({ ...p, [cfg.hoursField]: t }))}
                    keyboardType="numeric"
                    placeholder="4.0"
                    placeholderTextColor="#94A3B8"
                  />

                  <Text style={styles.inputLabel}>Allowed Breaks (Tap to Toggle)</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
                    {[
                      { key: 'lunch', label: `Lunch (${form.lunch_minutes || 0}m)` },
                      { key: 'power1', label: `Power 1 (${form.power1_minutes || 0}m)` },
                      { key: 'power2', label: `Power 2 (${form.power2_minutes || 0}m)` },
                    ].map((bOpt) => {
                      const active = brkSet.has(bOpt.key)
                      return (
                        <TouchableOpacity
                          key={bOpt.key}
                          onPress={() => toggleHalfBreak(cfg.breaksField, bOpt.key)}
                          style={[
                            styles.radiusPill,
                            active && styles.radiusPillActive,
                            { flexDirection: 'row', alignItems: 'center', gap: 5 },
                          ]}
                          activeOpacity={0.8}
                        >
                          <Ionicons
                            name={active ? 'checkbox' : 'square-outline'}
                            size={15}
                            color={active ? '#FFFFFF' : '#64748B'}
                          />
                          <Text style={[styles.radiusPillText, active && styles.radiusPillTextActive]}>
                            {bOpt.label}
                          </Text>
                        </TouchableOpacity>
                      )
                    })}
                  </View>
                  <Text style={{ fontSize: 11, color: '#64748B', marginTop: 6 }}>
                    {brkSet.size === 0
                      ? 'No breaks allowed for this half-day shift.'
                      : `Allowed: ${Array.from(brkSet).join(', ')} (paid, not deducted from worked hours).`}
                  </Text>
                </View>
              )
            })}

            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={[styles.sectionIconWrap, { backgroundColor: '#EEF2FF' }]}>
                  <Ionicons name="shield-checkmark" size={20} color="#4F46E5" />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.sectionTitle}>Half-Day OT Buffer Rule</Text>
                  <Text style={styles.sectionSub}>Global default (Admin &amp; HR can override per employee)</Text>
                </View>
              </View>

              <Text style={styles.inputLabel}>Half-Day OT Buffer (Hours after half-day target before OT)</Text>
              <TextInput
                style={styles.input}
                value={form.half_day_ot_buffer_hours}
                onChangeText={(t) => setForm((p) => ({ ...p, half_day_ot_buffer_hours: t }))}
                keyboardType="numeric"
                placeholder="1.0 (0 = pay > target immediately)"
                placeholderTextColor="#94A3B8"
              />
            </View>
          </>
        )}

        {/* Short Leave Rules Tab */}
        {activeTab === 'short_leave' && (
          <>
            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={[styles.sectionIconWrap, { backgroundColor: '#EEF2FF' }]}>
                  <Ionicons name="hourglass" size={20} color="#4F46E5" />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.sectionTitle}>Short Leave Duration &amp; Windows</Text>
                  <Text style={styles.sectionSub}>Admin-controlled daily limit, shift windows &amp; monthly cap</Text>
                </View>
              </View>

              <View style={styles.rowTwo}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.inputLabel}>Max Hours / Day</Text>
                  <TextInput
                    style={styles.input}
                    value={form.short_leave_max_hours}
                    onChangeText={(t) => setForm((p) => ({ ...p, short_leave_max_hours: t }))}
                    keyboardType="numeric"
                    placeholder="2.0"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.inputLabel}>Monthly Cap (0 = Unlim)</Text>
                  <TextInput
                    style={styles.input}
                    value={form.short_leave_monthly_limit}
                    onChangeText={(t) => setForm((p) => ({ ...p, short_leave_monthly_limit: t }))}
                    keyboardType="numeric"
                    placeholder="0"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              </View>

              <View style={styles.rowTwo}>
                <View style={{ flex: 1, marginRight: 8 }}>
                  <Text style={styles.inputLabel}>First Window (Hrs)</Text>
                  <TextInput
                    style={styles.input}
                    value={form.short_leave_first_window_hours}
                    onChangeText={(t) => setForm((p) => ({ ...p, short_leave_first_window_hours: t }))}
                    keyboardType="numeric"
                    placeholder="2.0 (0 = off)"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
                <View style={{ flex: 1, marginLeft: 8 }}>
                  <Text style={styles.inputLabel}>Last Window (Hrs)</Text>
                  <TextInput
                    style={styles.input}
                    value={form.short_leave_last_window_hours}
                    onChangeText={(t) => setForm((p) => ({ ...p, short_leave_last_window_hours: t }))}
                    keyboardType="numeric"
                    placeholder="2.0 (0 = off)"
                    placeholderTextColor="#94A3B8"
                  />
                </View>
              </View>

              <View style={[styles.toggleRow, { marginTop: 12, marginBottom: 0 }]}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={styles.toggleLabel}>Allow Mid-Shift Short Leave</Text>
                  <Text style={styles.toggleSub}>
                    {form.short_leave_allow_mid_shift
                      ? 'Active: Employees can pick any time inside shift hours.'
                      : 'Restricted: Allowed only within First or Last window.'}
                  </Text>
                </View>
                <Switch
                  value={Boolean(form.short_leave_allow_mid_shift)}
                  onValueChange={(val) => setForm((p) => ({ ...p, short_leave_allow_mid_shift: val }))}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={form.short_leave_allow_mid_shift ? '#4F46E5' : '#F8FAFC'}
                />
              </View>
            </View>

            <View style={styles.sectionCard}>
              <View style={styles.sectionHeader}>
                <View style={[styles.sectionIconWrap, { backgroundColor: '#ECFDF5' }]}>
                  <Ionicons name="shield-checkmark" size={20} color="#10B981" />
                </View>
                <View style={{ flex: 1, marginLeft: 10 }}>
                  <Text style={styles.sectionTitle}>Short Leave Cover &amp; OT Rule</Text>
                  <Text style={styles.sectionSub}>Global defaults (can also override per employee)</Text>
                </View>
              </View>

              <Text style={styles.inputLabel}>Short Leave OT Buffer (Hours before OT starts)</Text>
              <TextInput
                style={styles.input}
                value={form.short_leave_ot_buffer_hours}
                onChangeText={(t) => setForm((p) => ({ ...p, short_leave_ot_buffer_hours: t }))}
                keyboardType="numeric"
                placeholder="1.0 (0 = no buffer)"
                placeholderTextColor="#94A3B8"
              />

              <View style={[styles.toggleRow, { marginTop: 12, marginBottom: 0 }]}>
                <View style={{ flex: 1, marginRight: 12 }}>
                  <Text style={styles.toggleLabel}>Allow Covering Unpaid Short Leave</Text>
                  <Text style={styles.toggleSub}>
                    {form.short_leave_can_cover
                      ? 'Active: Working longer recovers lost short-leave pay (up to full target).'
                      : 'Off: Regular work stays capped at short-leave work target.'}
                  </Text>
                </View>
                <Switch
                  value={Boolean(form.short_leave_can_cover)}
                  onValueChange={(val) => setForm((p) => ({ ...p, short_leave_can_cover: val }))}
                  trackColor={{ false: '#CBD5E1', true: '#818CF8' }}
                  thumbColor={form.short_leave_can_cover ? '#4F46E5' : '#F8FAFC'}
                />
              </View>
            </View>
          </>
        )}

        {/* Big Save Button */}
        <TouchableOpacity
          style={[styles.bigSaveBtn, (saving || !isBreakTotalValid) && { opacity: 0.55 }]}
          onPress={handleSave}
          disabled={saving || !isBreakTotalValid}
          activeOpacity={0.85}
        >
          {saving ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <>
              <Ionicons name="checkmark-done" size={20} color="#FFFFFF" style={{ marginRight: 6 }} />
              <Text style={styles.bigSaveBtnText}>Save Office Settings</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    </KeyboardScreenWrapper>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#64748B',
    fontWeight: '600',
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
  topBarTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  saveTopBtn: {
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
  },
  saveTopBtnText: {
    color: '#4F46E5',
    fontWeight: '700',
    fontSize: 14,
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  sectionCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  sectionIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  sectionSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  toggleLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
  },
  toggleSub: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    marginTop: 10,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  searchRow: {
    flexDirection: 'row',
    gap: 8,
  },
  searchInput: {
    flex: 1,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  searchBtn: {
    backgroundColor: '#4F46E5',
    paddingHorizontal: 16,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  searchBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  searchResultsBox: {
    marginTop: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    overflow: 'hidden',
  },
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  searchResultText: {
    marginLeft: 8,
    fontSize: 13,
    color: '#1E293B',
    flex: 1,
  },
  gpsCalibrateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    borderRadius: 10,
    paddingVertical: 11,
    marginTop: 12,
    marginBottom: 6,
  },
  gpsCalibrateBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#4F46E5',
  },
  rowTwo: {
    flexDirection: 'row',
  },
  radiusPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  radiusPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  radiusPillActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  radiusPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  radiusPillTextActive: {
    color: '#FFFFFF',
  },
  modeTabsRow: {
    flexDirection: 'row',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    padding: 3,
    marginTop: 4,
  },
  modeTab: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  modeTabActive: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  modeTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  modeTabTextActive: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  bigSaveBtn: {
    flexDirection: 'row',
    backgroundColor: '#4F46E5',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    shadowColor: '#4F46E5',
    shadowOpacity: 0.3,
    shadowRadius: 6,
    elevation: 3,
  },
  bigSaveBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 16,
  },
})
