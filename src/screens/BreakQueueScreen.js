import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  RefreshControl,
  ScrollView,
  Modal,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import DatePickerModal from '../components/DatePickerModal'
import { getLocalDateString } from '../utils/date'
import { KeyboardScreenWrapper } from '../components/KeyboardModalOverlay'

export default function BreakQueueScreen({ onBack }) {
  const { user, isAdmin, isHR } = useAuth()
  const canSeeTeamQueue = isAdmin || isHR

  // Tabs ONLY for HR (Master Admin strictly sees Team Live Queue; Employees strictly see My Break Log)
  const [activeTab, setActiveTab] = useState(canSeeTeamQueue ? 'team' : 'my')
  const effectiveTab = isAdmin ? 'team' : activeTab
  const [rows, setRows] = useState([])
  const [myLog, setMyLog] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [targetDate, setTargetDate] = useState(() => getLocalDateString())
  const [showDateModal, setShowDateModal] = useState(false)

  const stepTargetDate = (offset) => {
    const d = new Date(`${targetDate}T00:00:00`)
    d.setDate(d.getDate() + offset)
    setTargetDate(getLocalDateString(d))
  }

  useEffect(() => {
    fetchData()
    if (targetDate !== getLocalDateString()) return undefined
    const timer = setInterval(() => {
      fetchData(false)
    }, 15000) // Polling every 15s for live break updates on today's date
    return () => clearInterval(timer)
  }, [effectiveTab, targetDate])

  useAutoRefresh(['attendance', 'leaves'], () => fetchData(false))

  const fetchData = async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      if (effectiveTab === 'team' && canSeeTeamQueue) {
        const res = await api.get('/attendance/break-queue', {
          params: { scope: 'all', date: targetDate },
        })
        setRows(res.data || [])
      } else {
        const res = await api.get('/attendance/break-queue', {
          params: { scope: 'my', date: targetDate },
        })
        const list = res.data || []
        setMyLog(list.length > 0 ? list[0] : null)
      }
    } catch (err) {
      console.warn('Break data fetch error:', err.message)
    } finally {
      if (showLoading) setLoading(false)
      setRefreshing(false)
    }
  }

  const formatRemaining = (seconds) => {
    if (!seconds || seconds <= 0) return 'Ending'
    const m = Math.floor(seconds / 60)
    const s = seconds % 60
    return `${m}m ${s}s`
  }

  const fmtDur = (seconds, fallbackMin = 0) => {
    const totalSec = seconds > 0 ? seconds : (fallbackMin || 0) * 60
    if (totalSec <= 0) return '0m'
    const m = Math.floor(totalSec / 60)
    const s = totalSec % 60
    if (m === 0) return `${s}s`
    return s > 0 ? `${m}m ${s}s` : `${m}m`
  }

  const onBreakCount = rows.filter((r) => r.on_break_now).length
  const activeInCount = rows.filter((r) => r.in_time && !r.out_time).length

  const filteredRows = rows.filter((r) => {
    const q = search.toLowerCase()
    return (
      r.user_name?.toLowerCase().includes(q) ||
      r.employee_id?.toLowerCase().includes(q) ||
      r.designation?.toLowerCase().includes(q)
    )
  })

  const renderQueueItem = ({ item }) => {
    const isOnBreak = item.on_break_now
    const isClockedOut = Boolean(item.out_time)

    return (
      <View style={[styles.card, isOnBreak && styles.cardOnBreak]}>
        <View style={styles.cardHeader}>
          <View style={[styles.avatar, isOnBreak && styles.avatarOnBreak]}>
            <Text style={[styles.avatarText, isOnBreak && styles.avatarTextOnBreak]}>
              {(item.user_name || 'U').substring(0, 2).toUpperCase()}
            </Text>
          </View>
          <View style={styles.headerInfo}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {item.user_name}
              </Text>
              {isOnBreak ? (
                <View style={styles.onBreakPill}>
                  <Ionicons name="cafe" size={12} color="#D97706" style={{ marginRight: 3 }} />
                  <Text style={styles.onBreakPillText}>
                    On Break ({formatRemaining(item.break_remaining_seconds)})
                  </Text>
                </View>
              ) : isClockedOut ? (
                <View style={styles.outPill}>
                  <Text style={styles.outPillText}>Punched Out</Text>
                </View>
              ) : (
                <View style={styles.workingPill}>
                  <Text style={styles.workingPillText}>Working</Text>
                </View>
              )}
            </View>
            <Text style={styles.subInfo}>
              {item.designation || 'Staff'} • ID: {item.employee_id}
            </Text>
          </View>
        </View>

        {/* Times & Break Durations */}
        <View style={styles.statsStrip}>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>IN Time</Text>
            <Text style={styles.statVal}>
              {item.in_time ? item.in_time.slice(11, 16) : '--:--'}
            </Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>OUT Time</Text>
            <Text style={styles.statVal}>
              {item.out_time ? item.out_time.slice(11, 16) : 'In Office'}
            </Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Lunch</Text>
            <Text style={styles.statVal}>{fmtDur(item.lunch_seconds, item.lunch_minutes)}</Text>
          </View>
          <View style={styles.statBox}>
            <Text style={styles.statLabel}>Power Breaks</Text>
            <Text style={styles.statVal}>
              {fmtDur(
                (item.power1_seconds || 0) + (item.power2_seconds || 0),
                (item.power1_minutes || 0) + (item.power2_minutes || 0)
              )}
            </Text>
          </View>
        </View>

        {/* Location Row */}
        {item.in_location ? (
          <View style={styles.locationRow}>
            <Ionicons name="location-outline" size={13} color="#64748B" />
            <Text style={styles.locationText} numberOfLines={1}>
              {item.in_location}
            </Text>
          </View>
        ) : null}
      </View>
    )
  }

  // Render "My Today's Break Log" (1:1 parity with web EmpBreakQueue.jsx)
  const renderMyBreakLog = () => {
    const totalSec = myLog?.break_total_seconds || 0
    const carryoverSec = myLog?.break_carryover_seconds || 0
    const lunchSec = myLog?.lunch_seconds || (myLog?.lunch_minutes || 0) * 60
    const p1Sec = myLog?.power1_seconds || (myLog?.power1_minutes || 0) * 60
    const p2Sec = myLog?.power2_seconds || (myLog?.power2_minutes || 0) * 60
    const lunchUsed = myLog?.lunch_used ?? lunchSec > 0
    const p1Used = myLog?.power1_used ?? p1Sec > 0
    const p2Used = myLog?.power2_used ?? p2Sec > 0
    const isOnBreak = !!myLog?.on_break_now

    const isToday = targetDate === getLocalDateString()

    return (
      <ScrollView
        contentContainerStyle={styles.myLogScroll}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true)
              fetchData(true)
            }}
          />
        }
      >
        {/* Title Header Matching Web */}
        <View style={styles.myLogHeaderCard}>
          <View style={styles.myLogHeaderLeft}>
            <Text style={styles.myLogSubtitle}>
              {isToday ? "Today's Breakdown (Real Time)" : 'Past Day Breakdown (Real Time)'}
            </Text>
            <Text style={styles.myLogMainTitle}>
              {isToday ? "My Today's Break Log" : 'My Break Log'}
            </Text>
            <Text style={styles.myLogDateText}>
              📅 {myLog?.att_date || targetDate}
            </Text>
          </View>
          {isOnBreak ? (
            <View style={styles.activeBreakBanner}>
              <Ionicons name="cafe" size={14} color="#D97706" />
              <Text style={styles.activeBreakBannerText}>
                Active ({formatRemaining(myLog?.break_remaining_seconds)})
              </Text>
            </View>
          ) : myLog ? (
            <View style={styles.readyBadge}>
              <Ionicons name="checkmark-circle" size={14} color="#059669" />
              <Text style={styles.readyBadgeText}>Recorded</Text>
            </View>
          ) : (
            <View style={[styles.readyBadge, { backgroundColor: '#F1F5F9' }]}>
              <Ionicons name="calendar-clear-outline" size={14} color="#64748B" />
              <Text style={[styles.readyBadgeText, { color: '#64748B' }]}>No Record</Text>
            </View>
          )}
        </View>

        {!myLog && (
          <View style={[styles.emptyWrap, { paddingVertical: 24, marginBottom: 12, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1, borderColor: '#E2E8F0' }]}>
            <Ionicons name="cafe-outline" size={34} color="#CBD5E1" />
            <Text style={styles.emptyTitle}>No Break Activity on {targetDate}</Text>
            <Text style={styles.emptySub}>Use the date picker above to view another day.</Text>
          </View>
        )}

        {carryoverSec > 0 && (
          <View
            style={{
              backgroundColor: '#EEF2FF',
              borderColor: '#C7D2FE',
              borderWidth: 1,
              borderRadius: 10,
              padding: 10,
              marginBottom: 12,
              flexDirection: 'row',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <Ionicons name="swap-horizontal" size={16} color="#4F46E5" />
            <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#4338CA', flex: 1 }}>
              +{fmtDur(carryoverSec)} saved from earlier break(s) — added to today's remaining breaks!
            </Text>
          </View>
        )}

        {/* Web Table Replica in SaaS Mobile Card Style */}
        <View style={styles.tableCard}>
          <View style={styles.tableCardHeader}>
            <Text style={styles.tableCardTitle}>Break Time Summary</Text>
            <Text style={styles.tableTotalBadge}>{fmtDur(totalSec)} total</Text>
          </View>

          {/* Table Header */}
          <View style={styles.tableRowHeader}>
            <Text style={[styles.tableCol, styles.colDate]}>Date</Text>
            <Text style={[styles.tableCol, styles.colBreak]}>Lunch</Text>
            <Text style={[styles.tableCol, styles.colBreak]}>Power 1</Text>
            <Text style={[styles.tableCol, styles.colBreak]}>Power 2</Text>
            <Text style={[styles.tableCol, styles.colTotal]}>Total</Text>
          </View>

          {/* Table Data Row (matches web row exactly with real duration) */}
          <View style={styles.tableRowData}>
            <Text style={[styles.tableColData, styles.colDate]}>
              {myLog?.att_date || targetDate}
            </Text>
            <Text style={[styles.tableColData, styles.colBreak, lunchUsed && styles.colUsed]}>
              {fmtDur(lunchSec)}
            </Text>
            <Text style={[styles.tableColData, styles.colBreak, p1Used && styles.colUsed]}>
              {fmtDur(p1Sec)}
            </Text>
            <Text style={[styles.tableColData, styles.colBreak, p2Used && styles.colUsed]}>
              {fmtDur(p2Sec)}
            </Text>
            <Text style={[styles.tableColData, styles.colTotal, styles.colTotalVal]}>
              {fmtDur(totalSec)}
            </Text>
          </View>
        </View>

        {/* Individual Break Detail Cards */}
        <View style={styles.breakCardsGrid}>
          {/* Lunch Card */}
          <View style={[styles.breakCardItem, lunchUsed && styles.breakCardUsed]}>
            <View style={styles.breakCardTop}>
              <View style={[styles.breakIconWrap, { backgroundColor: '#FEF3C7' }]}>
                <Ionicons name="restaurant" size={20} color="#D97706" />
              </View>
              <Text style={[styles.breakStatusBadge, lunchUsed ? styles.badgeUsed : styles.badgeAvail]}>
                {lunchUsed ? 'Used ✓' : carryoverSec > 0 ? `+${fmtDur(carryoverSec)} Bonus` : 'Available'}
              </Text>
            </View>
            <Text style={styles.breakCardTitle}>Lunch Break</Text>
            <Text style={styles.breakCardMins}>{fmtDur(lunchSec)}</Text>
            <Text style={styles.breakCardDesc}>Standard daily meal break (unused time shifts today)</Text>
          </View>

          {/* Power Break 1 Card */}
          <View style={[styles.breakCardItem, p1Used && styles.breakCardUsed]}>
            <View style={styles.breakCardTop}>
              <View style={[styles.breakIconWrap, { backgroundColor: '#EEF2FF' }]}>
                <Ionicons name="cafe" size={20} color="#4F46E5" />
              </View>
              <Text style={[styles.breakStatusBadge, p1Used ? styles.badgeUsed : styles.badgeAvail]}>
                {p1Used ? 'Used ✓' : carryoverSec > 0 ? `+${fmtDur(carryoverSec)} Bonus` : 'Available'}
              </Text>
            </View>
            <Text style={styles.breakCardTitle}>Power Break 1</Text>
            <Text style={styles.breakCardMins}>{fmtDur(p1Sec)}</Text>
            <Text style={styles.breakCardDesc}>Morning refreshment window</Text>
          </View>

          {/* Power Break 2 Card */}
          <View style={[styles.breakCardItem, p2Used && styles.breakCardUsed]}>
            <View style={styles.breakCardTop}>
              <View style={[styles.breakIconWrap, { backgroundColor: '#E0F2FE' }]}>
                <Ionicons name="flash" size={20} color="#0284C7" />
              </View>
              <Text style={[styles.breakStatusBadge, p2Used ? styles.badgeUsed : styles.badgeAvail]}>
                {p2Used ? 'Used ✓' : carryoverSec > 0 ? `+${fmtDur(carryoverSec)} Bonus` : 'Available'}
              </Text>
            </View>
            <Text style={styles.breakCardTitle}>Power Break 2</Text>
            <Text style={styles.breakCardMins}>{fmtDur(p2Sec)}</Text>
            <Text style={styles.breakCardDesc}>Evening tea &amp; recharge window</Text>
          </View>
        </View>

        {/* Punch & Shift Context */}
        <View style={styles.shiftCard}>
          <View style={styles.shiftCardRow}>
            <View style={styles.shiftInfoCol}>
              <Text style={styles.shiftInfoLabel}>Punch IN Time</Text>
              <Text style={styles.shiftInfoVal}>
                {myLog?.in_time ? myLog.in_time.slice(11, 16) : '--:--'}
              </Text>
            </View>
            <View style={styles.shiftDivider} />
            <View style={styles.shiftInfoCol}>
              <Text style={styles.shiftInfoLabel}>Punch OUT Time</Text>
              <Text style={styles.shiftInfoVal}>
                {myLog?.out_time ? myLog.out_time.slice(11, 16) : 'Shift Active'}
              </Text>
            </View>
            <View style={styles.shiftDivider} />
            <View style={styles.shiftInfoCol}>
              <Text style={styles.shiftInfoLabel}>Real Total Break</Text>
              <Text style={[styles.shiftInfoVal, { color: '#4F46E5' }]}>
                {fmtDur(totalSec)}
              </Text>
            </View>
          </View>
        </View>
      </ScrollView>
    )
  }

  return (
    <KeyboardScreenWrapper style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>
          {effectiveTab === 'my'
            ? targetDate === getLocalDateString()
              ? "My Today's Break Log"
              : 'My Break Log'
            : 'Live Break Queue'}
        </Text>
        <View style={{ width: 38 }} />
      </View>

      {/* Date Navigator shared across BOTH Employee My Break Log & Admin/HR Team Queue */}
      <View style={styles.sharedDateBar}>
        <TouchableOpacity
          style={styles.dateStepBtn}
          onPress={() => stepTargetDate(-1)}
          activeOpacity={0.75}
        >
          <Ionicons name="chevron-back" size={16} color="#4F46E5" />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.dateCenterBtn}
          onPress={() => setShowDateModal(true)}
          activeOpacity={0.8}
        >
          <Ionicons name="calendar-outline" size={15} color="#4F46E5" style={{ marginRight: 6 }} />
          <Text style={styles.dateCenterText}>{targetDate}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.dateStepBtn}
          onPress={() => stepTargetDate(1)}
          activeOpacity={0.75}
        >
          <Ionicons name="chevron-forward" size={16} color="#4F46E5" />
        </TouchableOpacity>
        {targetDate !== getLocalDateString() && (
          <TouchableOpacity
            style={styles.dateTodayBtn}
            onPress={() => setTargetDate(getLocalDateString())}
            activeOpacity={0.8}
          >
            <Text style={styles.dateTodayText}>Today</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Tabs ONLY for HR (Master Admin sees strictly Team Live Queue; Employees see strictly My Break Log) */}
      {isHR && (
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'team' && styles.tabItemActive]}
            onPress={() => setActiveTab('team')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="people"
              size={15}
              color={activeTab === 'team' ? '#4F46E5' : '#64748B'}
              style={{ marginRight: 5 }}
            />
            <Text style={[styles.tabText, activeTab === 'team' && styles.tabTextActive]}>
              Team Live Queue ({onBreakCount})
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'my' && styles.tabItemActive]}
            onPress={() => setActiveTab('my')}
            activeOpacity={0.8}
          >
            <Ionicons
              name="person"
              size={15}
              color={activeTab === 'my' ? '#4F46E5' : '#64748B'}
              style={{ marginRight: 5 }}
            />
            <Text style={[styles.tabText, activeTab === 'my' && styles.tabTextActive]}>
              My Break Log
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.loadingText}>
            {effectiveTab === 'my' ? "Loading today's break log..." : 'Loading live break status...'}
          </Text>
        </View>
      ) : effectiveTab === 'my' ? (
        renderMyBreakLog()
      ) : (
        <>
          {/* Real-time KPI Stats Banner for Team Queue */}
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, { backgroundColor: '#FEF3C7', borderColor: '#FDE68A' }]}>
              <Text style={[styles.kpiLabel, { color: '#B45309' }]}>Currently On Break</Text>
              <Text style={[styles.kpiValue, { color: '#D97706' }]}>{onBreakCount}</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: '#ECFDF5', borderColor: '#BBF7D0' }]}>
              <Text style={[styles.kpiLabel, { color: '#047857' }]}>Active In Shift</Text>
              <Text style={[styles.kpiValue, { color: '#059669' }]}>{activeInCount}</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }]}>
              <Text style={[styles.kpiLabel, { color: '#4338CA' }]}>Total Logged</Text>
              <Text style={[styles.kpiValue, { color: '#4F46E5' }]}>{rows.length}</Text>
            </View>
          </View>

          {/* Search Input (Date Navigator sits above for both Employee & Team views) */}
          <View style={styles.searchSection}>
            <View style={styles.searchWrap}>
              <Ionicons name="search" size={18} color="#94A3B8" />
              <TextInput
                style={styles.searchInput}
                placeholder="Search employee..."
                value={search}
                onChangeText={setSearch}
                placeholderTextColor="#94A3B8"
              />
              {search ? (
                <TouchableOpacity onPress={() => setSearch('')}>
                  <Ionicons name="close-circle" size={18} color="#94A3B8" />
                </TouchableOpacity>
              ) : null}
            </View>
          </View>

          <FlatList
            keyboardShouldPersistTaps="handled"
            data={filteredRows}
            keyExtractor={(item) => String(item.id || item.employee_id)}
            renderItem={renderQueueItem}
            contentContainerStyle={styles.list}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={() => {
                  setRefreshing(true)
                  fetchData(true)
                }}
              />
            }
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Ionicons name="cafe-outline" size={48} color="#CBD5E1" />
                <Text style={styles.emptyTitle}>No Break Activity on {targetDate}</Text>
                <Text style={styles.emptySub}>No team members have clocked in or taken breaks on this date.</Text>
              </View>
            }
          />
        </>
      )}

      {/* Calendar Date Picker */}
      <DatePickerModal
        visible={showDateModal}
        value={targetDate}
        title="Select Break Queue Date"
        onSelect={setTargetDate}
        onClose={() => setShowDateModal(false)}
      />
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
    paddingBottom: 12,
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
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    marginHorizontal: 16,
    marginTop: 10,
    borderRadius: 12,
    padding: 4,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 8,
  },
  tabItemActive: {
    backgroundColor: '#EEF2FF',
  },
  tabText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#4F46E5',
    fontWeight: '700',
  },

  /* My Break Log Styles */
  myLogScroll: {
    padding: 16,
    paddingBottom: 40,
  },
  myLogHeaderCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  myLogHeaderLeft: {
    flex: 1,
  },
  myLogSubtitle: {
    fontSize: 11,
    fontWeight: '700',
    color: '#64748B',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  myLogMainTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  myLogDateText: {
    fontSize: 12,
    color: '#4F46E5',
    fontWeight: '600',
    marginTop: 4,
  },
  activeBreakBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  activeBreakBannerText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#D97706',
  },
  readyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#A7F3D0',
  },
  readyBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#059669',
  },

  /* Table Replica */
  tableCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tableCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  tableCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  tableTotalBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4F46E5',
    backgroundColor: '#EEF2FF',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tableRowHeader: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  tableCol: {
    fontSize: 11,
    fontWeight: '800',
    color: '#64748B',
    textTransform: 'uppercase',
  },
  tableRowData: {
    flexDirection: 'row',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
    alignItems: 'center',
  },
  tableColData: {
    fontSize: 13,
    color: '#0F172A',
    fontWeight: '600',
  },
  colDate: {
    flex: 2,
  },
  colBreak: {
    flex: 1.2,
    textAlign: 'center',
  },
  colTotal: {
    flex: 1.5,
    textAlign: 'right',
  },
  colUsed: {
    color: '#15803D',
    fontWeight: '800',
  },
  colTotalVal: {
    color: '#4F46E5',
    fontWeight: '800',
  },

  /* Individual Break Cards */
  breakCardsGrid: {
    gap: 10,
    marginBottom: 14,
  },
  breakCardItem: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  breakCardUsed: {
    borderColor: '#A7F3D0',
    backgroundColor: '#FAFCFA',
  },
  breakCardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  breakIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  breakStatusBadge: {
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeUsed: {
    backgroundColor: '#ECFDF5',
    color: '#059669',
  },
  badgeAvail: {
    backgroundColor: '#F1F5F9',
    color: '#64748B',
  },
  breakCardTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
  },
  breakCardMins: {
    fontSize: 22,
    fontWeight: '900',
    color: '#0F172A',
    marginTop: 2,
  },
  breakCardSub: {
    fontSize: 13,
    fontWeight: '500',
    color: '#64748B',
  },
  breakCardDesc: {
    fontSize: 11.5,
    color: '#64748B',
    marginTop: 2,
  },

  /* Shift Card */
  shiftCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  shiftCardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shiftInfoCol: {
    flex: 1,
    alignItems: 'center',
  },
  shiftInfoLabel: {
    fontSize: 10.5,
    color: '#94A3B8',
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  shiftInfoVal: {
    fontSize: 14,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 3,
  },
  shiftDivider: {
    width: 1,
    height: 30,
    backgroundColor: '#E2E8F0',
  },

  /* Team Live Queue Styles */
  kpiRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  kpiCard: {
    flex: 1,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
  },
  kpiLabel: {
    fontSize: 10,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  kpiValue: {
    fontSize: 18,
    fontWeight: '900',
    marginTop: 2,
  },
  searchSection: {
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#0F172A',
  },
  list: {
    paddingHorizontal: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardOnBreak: {
    borderColor: '#FCD34D',
    backgroundColor: '#FFFDF5',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  avatarOnBreak: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  avatarText: {
    fontSize: 15,
    fontWeight: '800',
    color: '#4F46E5',
  },
  avatarTextOnBreak: {
    color: '#D97706',
  },
  headerInfo: {
    flex: 1,
    marginLeft: 10,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  name: {
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
    flex: 1,
  },
  onBreakPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#FDE68A',
  },
  onBreakPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D97706',
  },
  workingPill: {
    backgroundColor: '#ECFDF5',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  workingPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#059669',
  },
  outPill: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  outPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#94A3B8',
  },
  subInfo: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  statsStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  statBox: {
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 10,
    color: '#94A3B8',
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  statVal: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
  },
  locationText: {
    fontSize: 11,
    color: '#64748B',
    marginLeft: 4,
  },
  emptyWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 50,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#334155',
    marginTop: 12,
  },
  emptySub: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
    textAlign: 'center',
  },
  sharedDateBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  dateStepBtn: {
    width: 34,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateCenterBtn: {
    flex: 1,
    height: 36,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F8FAFC',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  dateCenterText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
  },
  dateTodayBtn: {
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dateTodayText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
  },
})
