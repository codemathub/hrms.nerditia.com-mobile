import React, { useEffect, useState } from 'react'
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'

const HOURS_24 = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const QUICK_MINS = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']

function parseHHMM(val, fallback = '09:30') {
  const src = /^\d{2}:\d{2}$/.test(String(val || '').trim()) ? String(val).trim() : fallback
  const [h, m] = src.split(':').map(Number)
  return {
    hour: Number.isNaN(h) ? 9 : Math.max(0, Math.min(23, h)),
    minute: Number.isNaN(m) ? 30 : Math.max(0, Math.min(59, m)),
  }
}

export default function TimePickerModal({
  visible,
  initialTime = '09:30',
  title = 'Select Time (24-Hour)',
  onClose,
  onSelect,
}) {
  const [hour, setHour] = useState(9)
  const [minute, setMinute] = useState(30)

  useEffect(() => {
    if (visible) {
      const parsed = parseHHMM(initialTime, '09:30')
      setHour(parsed.hour)
      setMinute(parsed.minute)
    }
  }, [visible, initialTime])

  const formatted = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={22} color="#64748B" />
            </TouchableOpacity>
          </View>

          <View style={styles.previewBox}>
            <Ionicons name="time-outline" size={20} color="#4F46E5" />
            <Text style={styles.previewText}>{formatted}</Text>
            <Text style={styles.previewSub}>24-Hour</Text>
          </View>

          <Text style={styles.sectionLbl}>Hour (00 – 23)</Text>
          <View style={styles.grid}>
            {HOURS_24.map((hStr) => {
              const hNum = Number(hStr)
              const active = hNum === hour
              return (
                <TouchableOpacity
                  key={hStr}
                  style={[styles.cell, active && styles.cellActive]}
                  onPress={() => setHour(hNum)}
                >
                  <Text style={[styles.cellText, active && styles.cellTextActive]}>{hStr}</Text>
                </TouchableOpacity>
              )
            })}
          </View>

          <View style={styles.minHeader}>
            <Text style={styles.sectionLbl}>Minute (00 – 59)</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TouchableOpacity
                style={styles.stepBtn}
                onPress={() => setMinute((m) => (m + 59) % 60)}
              >
                <Text style={styles.stepBtnText}>-1m</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.stepBtn}
                onPress={() => setMinute((m) => (m + 1) % 60)}
              >
                <Text style={styles.stepBtnText}>+1m</Text>
              </TouchableOpacity>
            </View>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6, paddingVertical: 4 }}>
            {QUICK_MINS.map((mStr) => {
              const mNum = Number(mStr)
              const active = mNum === minute
              return (
                <TouchableOpacity
                  key={mStr}
                  style={[styles.minChip, active && styles.cellActive]}
                  onPress={() => setMinute(mNum)}
                >
                  <Text style={[styles.cellText, active && styles.cellTextActive]}>{mStr}</Text>
                </TouchableOpacity>
              )
            })}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.cancelBtn} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.confirmBtn} onPress={() => onSelect && onSelect(formatted)}>
              <Text style={styles.confirmText}>Set {formatted}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  )
}

export function TimePickerField({
  value,
  placeholder = '09:30',
  title = 'Select Time (24-Hour)',
  onChange,
  style,
}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <TouchableOpacity
        style={[styles.field, style]}
        onPress={() => setOpen(true)}
        activeOpacity={0.75}
      >
        <Ionicons name="time-outline" size={16} color="#4F46E5" />
        <Text style={[styles.fieldText, !value && { color: '#94A3B8' }]}>
          {value || placeholder}
        </Text>
      </TouchableOpacity>
      <TimePickerModal
        visible={open}
        initialTime={value || placeholder}
        title={title}
        onClose={() => setOpen(false)}
        onSelect={(t) => {
          setOpen(false)
          onChange && onChange(t)
        }}
      />
    </>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: { fontSize: 16, fontWeight: '800', color: '#0F172A' },
  previewBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#EEF2FF',
    borderRadius: 12,
    paddingVertical: 10,
    marginBottom: 12,
  },
  previewText: { fontSize: 22, fontWeight: '800', color: '#312E81' },
  previewSub: { fontSize: 11, fontWeight: '700', color: '#4F46E5' },
  sectionLbl: { fontSize: 12, fontWeight: '700', color: '#475569', marginBottom: 6 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 12,
  },
  cell: {
    width: '14.8%',
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  cellActive: { backgroundColor: '#4F46E5' },
  cellText: { fontSize: 13, fontWeight: '700', color: '#1E293B' },
  cellTextActive: { color: '#FFFFFF' },
  minHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  stepBtn: {
    backgroundColor: '#E2E8F0',
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  stepBtnText: { fontSize: 11.5, fontWeight: '700', color: '#0F172A' },
  minChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  footer: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#F1F5F9',
  },
  cancelText: { fontSize: 13, fontWeight: '700', color: '#475569' },
  confirmBtn: {
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
  },
  confirmText: { fontSize: 13, fontWeight: '700', color: '#FFFFFF' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  fieldText: { fontSize: 14, fontWeight: '700', color: '#0F172A' },
})
