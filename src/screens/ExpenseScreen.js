import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
  RefreshControl,
  Image,
  ScrollView,
  Share,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'
import api, { getBaseUrl } from '../api/client'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import ImagePreviewModal, {
  isImageFile,
  openAttachment,
} from '../components/ImagePreviewModal'
import DatePickerModal, { DatePickerField } from '../components/DatePickerModal'
import { getLocalDateString } from '../utils/date'

export default function ExpenseScreen({ onBack, initialParams }) {
  const { user, isAdmin, isHR, hasPermission } = useAuth()
  const canManageExpenses = hasPermission('manage_petty_cash')

  const [activeTab, setActiveTab] = useState(() => {
    if (initialParams?.type === 'petty_cash_submitted' && canManageExpenses) return 'team'
    if (initialParams?.type === 'petty_cash_status' && !isAdmin) return 'my'
    return isAdmin ? 'team' : 'my'
  }) // 'my' | 'team' | 'owner'
  const [claims, setClaims] = useState([])
  const [ownerExpenses, setOwnerExpenses] = useState([])
  const [deposits, setDeposits] = useState([])
  const [staffUsers, setStaffUsers] = useState([])
  const [balance, setBalance] = useState(user?.petty_cash_balance || 0)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [monthFilter, setMonthFilter] = useState('') // '' = All Months, or 'YYYY-MM'

  // Submit Claim / Admin Expense Modal
  const [showClaimModal, setShowClaimModal] = useState(false)
  const [previewImage, setPreviewImage] = useState(null)
  const [claimUserId, setClaimUserId] = useState('')
  const [claimDate, setClaimDate] = useState(() => getLocalDateString())
  const [showClaimDatePicker, setShowClaimDatePicker] = useState(false)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [receiptImage, setReceiptImage] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // Deposit Modal (Admin / HR)
  const [showDepositModal, setShowDepositModal] = useState(false)
  const [depUserId, setDepUserId] = useState('')
  const [depAmount, setDepAmount] = useState('')
  const [depNotes, setDepNotes] = useState('')
  const [savingDeposit, setSavingDeposit] = useState(false)

  // Owner Expense Modal (Master Admin)
  const [showOwnerModal, setShowOwnerModal] = useState(false)
  const [ownerItem, setOwnerItem] = useState('')
  const [ownerAmount, setOwnerAmount] = useState('')
  const [ownerDate, setOwnerDate] = useState(() => getLocalDateString())
  const [showOwnerDatePicker, setShowOwnerDatePicker] = useState(false)
  const [ownerMode, setOwnerMode] = useState('petty_cash')
  const [ownerBill, setOwnerBill] = useState(null)
  const [savingOwner, setSavingOwner] = useState(false)

  useEffect(() => {
    fetchExpenses()
  }, [activeTab, monthFilter])

  useAutoRefresh(['petty_cash', 'owner_expenses'], () => fetchExpenses(true))

  const loadStaffList = async () => {
    if (staffUsers.length > 0) return staffUsers
    try {
      const res = await api.get('/users?status=1')
      const list = (res.data || []).filter((u) => u.user_type !== 1)
      setStaffUsers(list)
      if (list.length > 0) {
        if (!claimUserId) setClaimUserId(String(list[0].user_id))
        if (!depUserId) setDepUserId(String(list[0].user_id))
      }
      return list
    } catch {
      return []
    }
  }

  const fetchExpenses = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      if (activeTab === 'owner' && isAdmin) {
        const res = await api.get('/owner-expenses')
        setOwnerExpenses(Array.isArray(res.data) ? res.data : [])
      } else if ((isAdmin || activeTab === 'team') && canManageExpenses) {
        const params = {}
        if (monthFilter) params.month = monthFilter
        const res = await api.get('/petty-cash', { params })
        setClaims(Array.isArray(res.data) ? res.data : [])
      } else {
        const res = await api.get('/petty-cash/my')
        if (res.data?.expenses) {
          setClaims(res.data.expenses)
          setDeposits(res.data.deposits || [])
          setBalance(res.data.balance ?? 0)
        } else {
          setClaims(Array.isArray(res.data) ? res.data : [])
        }
      }
    } catch (err) {
      console.warn('Expense fetch error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  const stepMonthFilter = (offset) => {
    const base = monthFilter ? new Date(`${monthFilter}-01T00:00:00`) : new Date()
    base.setMonth(base.getMonth() + offset)
    setMonthFilter(`${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}`)
  }

  const handlePickImage = async (fromCamera = false) => {
    let result
    if (fromCamera) {
      const { status } = await ImagePicker.requestCameraPermissionsAsync()
      if (status !== 'granted') {
        Alert.alert('Permission Denied', 'Camera permission is required to capture receipts.')
        return
      }
      result = await ImagePicker.launchCameraAsync({
        allowsEditing: true,
        quality: 0.7,
      })
    } else {
      result = await ImagePicker.launchImageLibraryAsync({
        allowsEditing: true,
        quality: 0.7,
      })
    }

    if (!result.canceled && result.assets && result.assets.length > 0) {
      setReceiptImage(result.assets[0].uri)
    }
  }

  const handleSubmitClaim = async () => {
    const claimAmount = parseFloat(amount)
    if (!claimAmount || claimAmount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid expense amount in ₹.')
      return
    }
    if (!reason.trim()) {
      Alert.alert('Required', 'Please enter the expense reason / purpose.')
      return
    }

    setSubmitting(true)
    try {
      const formData = new FormData()
      formData.append('amount', String(claimAmount))
      formData.append('item_name', reason.trim())
      if (claimDate) formData.append('purchase_date', claimDate)
      if (canManageExpenses && (isAdmin || activeTab === 'team') && claimUserId) {
        formData.append('user_id', String(claimUserId))
      }

      if (receiptImage) {
        const filename = receiptImage.split('/').pop() || 'receipt.jpg'
        const match = /\.(\w+)$/.exec(filename)
        const type = match ? `image/${match[1]}` : 'image/jpeg'
        formData.append('bill', {
          uri: receiptImage,
          name: filename,
          type,
        })
      }

      await api.post('/petty-cash', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })

      Alert.alert('Success', 'Petty cash expense recorded!')
      setShowClaimModal(false)
      setAmount('')
      setReason('')
      setReceiptImage(null)
      fetchExpenses()
    } catch (err) {
      Alert.alert('Claim Failed', err.response?.data?.detail || 'Could not submit claim.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateDeposit = async () => {
    const depVal = parseFloat(depAmount)
    if (!depUserId || !depVal || depVal <= 0) {
      Alert.alert('Invalid Input', 'Select an employee and enter a valid deposit amount.')
      return
    }
    setSavingDeposit(true)
    try {
      await api.post('/petty-cash/deposit', {
        user_id: Number(depUserId),
        amount: depVal,
        notes: depNotes.trim() || null,
      })
      Alert.alert('Deposit Added', 'Cash deposit recorded and balance updated.')
      setShowDepositModal(false)
      setDepAmount('')
      setDepNotes('')
      fetchExpenses()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to record deposit.')
    } finally {
      setSavingDeposit(false)
    }
  }

  const handleCreateOwnerExpense = async () => {
    const val = parseFloat(ownerAmount)
    if (!ownerItem.trim() || !val || val <= 0) {
      Alert.alert('Required', 'Enter item name and a valid amount.')
      return
    }
    setSavingOwner(true)
    try {
      const fd = new FormData()
      fd.append('item_name', ownerItem.trim())
      fd.append('amount', String(val))
      fd.append('expense_date', ownerDate || getLocalDateString())
      fd.append('payment_mode', ownerMode)
      fd.append('status', 'paid')
      if (ownerBill) {
        const fname = ownerBill.split('/').pop() || 'owner_bill.jpg'
        const m = /\.(\w+)$/.exec(fname)
        fd.append('bill', { uri: ownerBill, name: fname, type: m ? `image/${m[1]}` : 'image/jpeg' })
      }
      await api.post('/owner-expenses', fd, { headers: { 'Content-Type': 'multipart/form-data' } })
      Alert.alert('Saved', 'Owner expense recorded.')
      setShowOwnerModal(false)
      setOwnerItem('')
      setOwnerAmount('')
      setOwnerBill(null)
      fetchExpenses()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to save owner expense.')
    } finally {
      setSavingOwner(false)
    }
  }

  const handleToggleOwnerStatus = async (item) => {
    const nextStatus = item.status === 'paid' ? 'pending' : 'paid'
    try {
      await api.patch('/owner-expenses/bulk-status', { ids: [item.id], status: nextStatus })
      fetchExpenses()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to update status.')
    }
  }

  const handleExportCsv = async () => {
    try {
      const params = monthFilter ? { month: monthFilter } : {}
      const res = await api.get('/export/petty-cash-csv', { params, responseType: 'text' })
      await Share.share({
        message: typeof res.data === 'string' ? res.data : JSON.stringify(res.data),
        title: `petty_cash_${monthFilter || 'all'}.csv`,
      })
    } catch (err) {
      Alert.alert('Export Error', err.response?.data?.detail || 'Could not export CSV.')
    }
  }

  const handleUpdateStatus = (claimId, newStatus) => {
    const labelMap = { approved: 'Approve', rejected: 'Reject', paid: 'Mark Paid' }
    Alert.alert(
      `${labelMap[newStatus] || 'Update'} Claim`,
      `Are you sure you want to mark this expense claim as ${newStatus}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Confirm',
          onPress: async () => {
            try {
              await api.patch('/petty-cash/bulk-status', {
                ids: [claimId],
                status: newStatus,
              })
              Alert.alert('Updated', `Claim marked as ${newStatus}.`)
              fetchExpenses()
            } catch (err) {
              Alert.alert('Error', err.response?.data?.detail || 'Failed to update claim.')
            }
          },
        },
      ]
    )
  }

  const resolveBillUrl = (billPath) => {
    if (!billPath) return ''
    if (billPath.startsWith('http://') || billPath.startsWith('https://')) return billPath
    const root = getBaseUrl().replace(/\/api$/, '')
    if (billPath.startsWith('/uploads/')) return `${root}${billPath}`
    if (billPath.startsWith('uploads/')) return `${root}/${billPath}`
    return `${root}/uploads/${billPath}`
  }

  const renderClaim = ({ item }) => {
    const isTeam = isAdmin || activeTab === 'team'
    const isApproved = item.status === 'approved'
    const isPaid = item.status === 'paid'
    const isPending = item.status === 'pending'
    const isRejected = item.status === 'rejected'

    return (
      <View style={styles.card}>
        <View style={styles.cardHeader}>
          <View style={{ flex: 1 }}>
            {isTeam && (
              <Text style={styles.empName}>{item.user_name || item.employee_id}</Text>
            )}
            <Text style={styles.amountText}>₹{parseFloat(item.amount || 0).toFixed(2)}</Text>
          </View>

          <View
            style={[
              styles.badge,
              isApproved || isPaid
                ? styles.badgeApproved
                : isRejected
                ? styles.badgeRejected
                : styles.badgePending,
            ]}
          >
            <Text
              style={[
                styles.badgeText,
                isApproved || isPaid
                  ? styles.textApproved
                  : isRejected
                  ? styles.textRejected
                  : styles.textPending,
              ]}
            >
              {item.status ? item.status.toUpperCase() : 'PENDING'}
            </Text>
          </View>
        </View>

        <Text style={styles.reasonText}>{item.item_name || item.reason}</Text>

        <View style={styles.dateBlock}>
          <Ionicons name="calendar-outline" size={14} color="#64748B" />
          <Text style={styles.dateText}>
            {item.purchase_date || item.created_at?.split('T')[0] || item.date || 'Today'}
          </Text>
          {item.bill_path ? (
            <TouchableOpacity
              onPress={() => openAttachment(item.bill_path, getBaseUrl(), setPreviewImage)}
              style={{ marginLeft: 10, flexDirection: 'row', alignItems: 'center', gap: 3 }}
            >
              <Ionicons
                name={isImageFile(item.bill_path) ? 'image-outline' : 'receipt-outline'}
                size={13}
                color="#4F46E5"
              />
              <Text style={{ fontSize: 11.5, color: '#4F46E5', fontWeight: '700' }}>
                {isImageFile(item.bill_path) ? 'View Bill Image' : 'Open Bill Doc'}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {/* HR / Admin Action Buttons for Pending or Approved Claims */}
        {isTeam && canManageExpenses && (isPending || isApproved) && (
          <View style={styles.actionRow}>
            {isPending && (
              <>
                <TouchableOpacity
                  style={styles.rejectBtn}
                  onPress={() => handleUpdateStatus(item.id, 'rejected')}
                >
                  <Ionicons name="close-circle-outline" size={16} color="#EF4444" />
                  <Text style={styles.rejectBtnText}>Reject</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.approveBtn}
                  onPress={() => handleUpdateStatus(item.id, 'approved')}
                >
                  <Ionicons name="checkmark-circle-outline" size={16} color="#FFFFFF" />
                  <Text style={styles.approveBtnText}>Approve</Text>
                </TouchableOpacity>
              </>
            )}

            <TouchableOpacity
              style={[styles.approveBtn, { backgroundColor: '#4F46E5' }]}
              onPress={() => handleUpdateStatus(item.id, 'paid')}
            >
              <Ionicons name="cash-outline" size={16} color="#FFFFFF" />
              <Text style={styles.approveBtnText}>Mark Paid</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    )
  }

  const pendingCount = claims.filter((c) => c.status === 'pending').length

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{isAdmin ? 'Petty Cash Ledger' : 'Petty Cash & Claims'}</Text>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={async () => {
            if (activeTab === 'owner' && isAdmin) {
              setOwnerDate(getLocalDateString())
              setShowOwnerModal(true)
            } else {
              setClaimDate(getLocalDateString())
              if (canManageExpenses && (isAdmin || activeTab === 'team')) await loadStaffList()
              setShowClaimModal(true)
            }
          }}
        >
          <Ionicons name="add-circle" size={26} color="#4F46E5" />
        </TouchableOpacity>
      </View>

      {/* Balance Card (Only for Employees & HR - Master Admin doesn't have an employee float) */}
      {!isAdmin && (
        <View style={styles.balanceCard}>
          <View style={styles.balanceInfo}>
            <Text style={styles.balanceLabel}>Your Petty Cash Float</Text>
            <Text style={styles.balanceValue}>₹{parseFloat(balance || 0).toFixed(2)}</Text>
            {deposits.length > 0 && (
              <Text style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                Last deposit: ₹{Number(deposits[0].amount || 0).toFixed(0)}
              </Text>
            )}
          </View>
          <View style={styles.balanceIconWrap}>
            <Ionicons name="wallet" size={28} color="#16A34A" />
          </View>
        </View>
      )}

      {/* Tabs for Admin (Team / Owner) and HR (My / Team) */}
      {(isAdmin || isHR) && (
        <View style={styles.tabBar}>
          {isHR && (
            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'my' && styles.tabItemActive]}
              onPress={() => setActiveTab('my')}
            >
              <Text style={[styles.tabText, activeTab === 'my' && styles.tabTextActive]}>
                My Claims
              </Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'team' && styles.tabItemActive]}
            onPress={() => setActiveTab('team')}
          >
            <Text style={[styles.tabText, activeTab === 'team' && styles.tabTextActive]}>
              Team Claims {pendingCount > 0 ? `(${pendingCount})` : ''}
            </Text>
          </TouchableOpacity>

          {isAdmin && (
            <TouchableOpacity
              style={[styles.tabItem, activeTab === 'owner' && styles.tabItemActive]}
              onPress={() => setActiveTab('owner')}
            >
              <Text style={[styles.tabText, activeTab === 'owner' && styles.tabTextActive]}>
                Owner Expenses
              </Text>
            </TouchableOpacity>
          )}
        </View>
      )}

      {/* Admin / HR Quick Actions: Cash Deposit & CSV Export */}
      {canManageExpenses && activeTab !== 'my' && activeTab !== 'owner' && (
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
          <TouchableOpacity
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#ECFDF5', borderRadius: 10, paddingVertical: 7 }}
            onPress={async () => {
              await loadStaffList()
              setShowDepositModal(true)
            }}
          >
            <Ionicons name="cash-outline" size={15} color="#059669" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#059669' }}>Add Cash Deposit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#EEF2FF', borderRadius: 10, paddingVertical: 7 }}
            onPress={handleExportCsv}
          >
            <Ionicons name="download-outline" size={15} color="#4F46E5" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#4F46E5' }}>Export CSV</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Search + Month + Status Filter Strip (matching Web PettyCashList) */}
      <View style={{ paddingHorizontal: 16, paddingVertical: 8, backgroundColor: '#FFFFFF', borderBottomWidth: 1, borderBottomColor: '#E2E8F0', gap: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', borderRadius: 10, paddingHorizontal: 12, height: 38, borderWidth: 1, borderColor: '#E2E8F0' }}>
          <Ionicons name="search" size={17} color="#94A3B8" />
          <TextInput
            style={{ flex: 1, marginLeft: 8, fontSize: 13.5, color: '#0F172A' }}
            placeholder="Search item or staff..."
            placeholderTextColor="#94A3B8"
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity onPress={() => setSearch('')}>
              <Ionicons name="close-circle" size={18} color="#94A3B8" />
            </TouchableOpacity>
          ) : null}
        </View>

        {(isAdmin || activeTab === 'team') && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <TouchableOpacity
              style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' }}
              onPress={() => stepMonthFilter(-1)}
            >
              <Ionicons name="chevron-back" size={16} color="#4F46E5" />
            </TouchableOpacity>
            <View style={{ flex: 1, height: 32, borderRadius: 8, borderWidth: 1, borderColor: '#CBD5E1', alignItems: 'center', justifyContent: 'center', backgroundColor: '#F8FAFC' }}>
              <Text style={{ fontSize: 12.5, fontWeight: '700', color: '#0F172A' }}>
                {monthFilter || 'All Months'}
              </Text>
            </View>
            <TouchableOpacity
              style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: '#EEF2FF', alignItems: 'center', justifyContent: 'center' }}
              onPress={() => stepMonthFilter(1)}
            >
              <Ionicons name="chevron-forward" size={16} color="#4F46E5" />
            </TouchableOpacity>
            {monthFilter ? (
              <TouchableOpacity
                style={{ height: 32, paddingHorizontal: 10, borderRadius: 8, borderWidth: 1, borderColor: '#CBD5E1', justifyContent: 'center' }}
                onPress={() => setMonthFilter('')}
              >
                <Text style={{ fontSize: 12, fontWeight: '700', color: '#475569' }}>All</Text>
              </TouchableOpacity>
            ) : null}
          </View>
        )}

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {['all', 'pending', 'approved', 'paid', 'rejected'].map((st) => {
            const sel = statusFilter === st
            return (
              <TouchableOpacity
                key={st}
                style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, backgroundColor: sel ? '#4F46E5' : '#F1F5F9', borderWidth: 1, borderColor: sel ? '#4F46E5' : '#E2E8F0' }}
                onPress={() => setStatusFilter(st)}
              >
                <Text style={{ fontSize: 11.5, fontWeight: '700', color: sel ? '#FFFFFF' : '#64748B', textTransform: 'capitalize' }}>
                  {st === 'all' ? 'All Statuses' : st}
                </Text>
              </TouchableOpacity>
            )
          })}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
        </View>
      ) : activeTab === 'owner' && isAdmin ? (
        <FlatList
          data={ownerExpenses.filter((o) => {
            if (statusFilter !== 'all' && o.status !== statusFilter) return false
            const q = search.toLowerCase()
            return !q || (o.item_name || '').toLowerCase().includes(q)
          })}
          keyExtractor={(item, idx) => String(item.id || idx)}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchExpenses()
              }}
            />
          }
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.cardHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.amountText}>₹{parseFloat(item.amount || 0).toFixed(2)}</Text>
                  <Text style={{ fontSize: 11, color: '#64748B', fontWeight: '600' }}>
                    {item.payment_mode === 'direct_paid_by_sir' ? 'Direct Paid' : 'Petty Cash'} • {item.expense_date}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => handleToggleOwnerStatus(item)}
                  style={[styles.badge, item.status === 'paid' ? styles.badgeApproved : styles.badgePending]}
                >
                  <Text style={[styles.badgeText, item.status === 'paid' ? styles.textApproved : styles.textPending]}>
                    {(item.status || 'pending').toUpperCase()}
                  </Text>
                </TouchableOpacity>
              </View>
              <Text style={styles.reasonText}>{item.item_name}</Text>
              {item.bill_path ? (
                <TouchableOpacity
                  onPress={() => openAttachment(item.bill_path, getBaseUrl(), setPreviewImage)}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}
                >
                  <Ionicons name={isImageFile(item.bill_path) ? 'image-outline' : 'document-outline'} size={14} color="#4F46E5" />
                  <Text style={{ fontSize: 12, color: '#4F46E5', fontWeight: '700' }}>
                    {isImageFile(item.bill_path) ? 'View Bill Image' : 'Open Bill Doc'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="receipt-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyText}>No owner expenses recorded. Tap + to add.</Text>
            </View>
          }
        />
      ) : (
        <FlatList
          data={claims.filter((c) => {
            if (statusFilter !== 'all' && c.status !== statusFilter) return false
            const q = search.toLowerCase()
            if (!q) return true
            return (
              (c.user_name || '').toLowerCase().includes(q) ||
              (c.item_name || c.reason || '').toLowerCase().includes(q) ||
              (c.employee_id || '').toLowerCase().includes(q)
            )
          })}
          keyExtractor={(item, idx) => String(item.id || idx)}
          renderItem={renderClaim}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchExpenses()
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="receipt-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyText}>
                {activeTab === 'team'
                  ? 'No team expense claims found.'
                  : 'No expenses claimed yet. Tap + to claim.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Claim Modal */}
      <Modal
        visible={showClaimModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowClaimModal(false)}
      >
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {canManageExpenses && (isAdmin || activeTab === 'team') ? 'Log Staff Expense' : 'Claim Petty Cash'}
                </Text>
                <TouchableOpacity onPress={() => setShowClaimModal(false)}>
                  <Ionicons name="close" size={22} color="#64748B" />
                </TouchableOpacity>
              </View>

              {canManageExpenses && (isAdmin || activeTab === 'team') && staffUsers.length > 0 && (
                <>
                  <Text style={styles.inputLabel}>Employee *</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 10 }} contentContainerStyle={{ gap: 6 }}>
                    {staffUsers.map((u) => {
                      const sel = String(u.user_id) === String(claimUserId)
                      return (
                        <TouchableOpacity
                          key={u.user_id}
                          onPress={() => setClaimUserId(String(u.user_id))}
                          style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: sel ? '#4F46E5' : '#F1F5F9' }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#FFFFFF' : '#334155' }}>
                            {u.user_name}
                          </Text>
                        </TouchableOpacity>
                      )
                    })}
                  </ScrollView>
                </>
              )}

              <Text style={styles.inputLabel}>Purchase Date</Text>
              <DatePickerField
                value={claimDate}
                placeholder="Pick purchase date"
                onPress={() => setShowClaimDatePicker(true)}
                style={{ marginBottom: 10 }}
              />

              <Text style={styles.inputLabel}>Amount (₹)</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                placeholder="e.g. 250.00"
                placeholderTextColor="#94A3B8"
                value={amount}
                onChangeText={setAmount}
              />

              <Text style={styles.inputLabel}>Expense Purpose / Reason</Text>
              <TextInput
                style={[styles.modalInput, { height: 75, textAlignVertical: 'top' }]}
                placeholder="Office supplies, client travel, refreshments..."
                placeholderTextColor="#94A3B8"
                multiline
                value={reason}
                onChangeText={setReason}
              />

              {/* Receipt photo button */}
              <Text style={styles.inputLabel}>Receipt / Bill Proof</Text>
              <View style={styles.imagePickerRow}>
                <TouchableOpacity
                  style={styles.pickBtn}
                  onPress={() => handlePickImage(true)}
                >
                  <Ionicons name="camera-outline" size={20} color="#4F46E5" />
                  <Text style={styles.pickBtnText}>Camera</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.pickBtn}
                  onPress={() => handlePickImage(false)}
                >
                  <Ionicons name="images-outline" size={20} color="#4F46E5" />
                  <Text style={styles.pickBtnText}>Gallery</Text>
                </TouchableOpacity>
              </View>

              {receiptImage && (
                <View style={styles.previewContainer}>
                  <Image source={{ uri: receiptImage }} style={styles.receiptPreview} />
                  <TouchableOpacity
                    style={styles.removeImageBtn}
                    onPress={() => setReceiptImage(null)}
                  >
                    <Ionicons name="close-circle" size={22} color="#EF4444" />
                  </TouchableOpacity>
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelBtn}
                  onPress={() => setShowClaimModal(false)}
                >
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={handleSubmitClaim}
                  disabled={submitting}
                >
                  {submitting ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <Text style={styles.saveBtnText}>Submit Claim</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <ImagePreviewModal
        imageUrl={previewImage}
        title="Expense Bill Preview"
        onClose={() => setPreviewImage(null)}
      />

      <DatePickerModal
        visible={showClaimDatePicker}
        value={claimDate}
        title="Select Purchase Date"
        onSelect={setClaimDate}
        onClose={() => setShowClaimDatePicker(false)}
      />

      {/* Deposit Modal (Admin / HR) */}
      <Modal visible={showDepositModal} transparent animationType="fade" onRequestClose={() => setShowDepositModal(false)}>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add Cash Deposit</Text>
              <TouchableOpacity onPress={() => setShowDepositModal(false)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <Text style={styles.inputLabel}>Employee *</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 10 }} contentContainerStyle={{ gap: 6 }}>
              {staffUsers.map((u) => {
                const sel = String(u.user_id) === String(depUserId)
                return (
                  <TouchableOpacity
                    key={u.user_id}
                    onPress={() => setDepUserId(String(u.user_id))}
                    style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: sel ? '#059669' : '#F1F5F9' }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#FFFFFF' : '#334155' }}>
                      {u.user_name}
                    </Text>
                  </TouchableOpacity>
                )
              })}
            </ScrollView>
            <Text style={styles.inputLabel}>Deposit Amount (₹) *</Text>
            <TextInput style={styles.modalInput} keyboardType="numeric" placeholder="e.g. 2000" value={depAmount} onChangeText={setDepAmount} />
            <Text style={styles.inputLabel}>Notes</Text>
            <TextInput style={styles.modalInput} placeholder="Optional notes..." value={depNotes} onChangeText={setDepNotes} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowDepositModal(false)}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: '#059669' }]} onPress={handleCreateDeposit} disabled={savingDeposit}>
                {savingDeposit ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.saveBtnText}>Add Deposit</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* Owner Expense Modal (Master Admin) */}
      <Modal visible={showOwnerModal} transparent animationType="fade" onRequestClose={() => setShowOwnerModal(false)}>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Add Owner Expense</Text>
                <TouchableOpacity onPress={() => setShowOwnerModal(false)}>
                  <Ionicons name="close" size={22} color="#64748B" />
                </TouchableOpacity>
              </View>
              <Text style={styles.inputLabel}>Item / Purpose *</Text>
              <TextInput style={styles.modalInput} placeholder="Item description..." value={ownerItem} onChangeText={setOwnerItem} />
              <Text style={styles.inputLabel}>Amount (₹) *</Text>
              <TextInput style={styles.modalInput} keyboardType="numeric" placeholder="e.g. 500" value={ownerAmount} onChangeText={setOwnerAmount} />
              <Text style={styles.inputLabel}>Expense Date</Text>
              <DatePickerField value={ownerDate} placeholder="Pick date" onPress={() => setShowOwnerDatePicker(true)} style={{ marginBottom: 10 }} />
              <Text style={styles.inputLabel}>Payment Mode</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                {[
                  { id: 'petty_cash', label: 'Petty Cash' },
                  { id: 'direct_paid_by_sir', label: 'Direct Paid' },
                ].map((m) => (
                  <TouchableOpacity
                    key={m.id}
                    onPress={() => setOwnerMode(m.id)}
                    style={{ flex: 1, paddingVertical: 8, borderRadius: 10, alignItems: 'center', backgroundColor: ownerMode === m.id ? '#EEF2FF' : '#F8FAFC', borderWidth: 1, borderColor: ownerMode === m.id ? '#4F46E5' : '#E2E8F0' }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '700', color: ownerMode === m.id ? '#4F46E5' : '#64748B' }}>{m.label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <TouchableOpacity
                style={styles.pickBtn}
                onPress={async () => {
                  const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.7 })
                  if (!res.canceled && res.assets?.length) setOwnerBill(res.assets[0].uri)
                }}
              >
                <Ionicons name="images-outline" size={18} color="#4F46E5" />
                <Text style={styles.pickBtnText}>{ownerBill ? 'Change Bill Photo' : 'Attach Bill Photo'}</Text>
              </TouchableOpacity>
              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowOwnerModal(false)}>
                  <Text style={styles.cancelBtnText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.saveBtn} onPress={handleCreateOwnerExpense} disabled={savingOwner}>
                  {savingOwner ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.saveBtnText}>Save Expense</Text>}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <DatePickerModal
        visible={showOwnerDatePicker}
        value={ownerDate}
        title="Select Expense Date"
        onSelect={setOwnerDate}
        onClose={() => setShowOwnerDatePicker(false)}
      />
    </View>
  )
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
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
  addBtn: {
    padding: 4,
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  balanceCard: {
    margin: 16,
    marginBottom: 8,
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  balanceInfo: {
    flex: 1,
  },
  balanceLabel: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  balanceValue: {
    fontSize: 24,
    fontWeight: '900',
    color: '#16A34A',
    marginTop: 2,
  },
  balanceIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabBar: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  tabItem: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  tabItemActive: {
    backgroundColor: '#EEF2FF',
    borderColor: '#C7D2FE',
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
  listContent: {
    padding: 16,
    paddingBottom: 36,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  empName: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 2,
  },
  amountText: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeApproved: {
    backgroundColor: '#DCFCE7',
  },
  badgePending: {
    backgroundColor: '#FEF3C7',
  },
  badgeRejected: {
    backgroundColor: '#FEE2E2',
  },
  badgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  textApproved: {
    color: '#15803D',
  },
  textPending: {
    color: '#B45309',
  },
  textRejected: {
    color: '#B91C1C',
  },
  reasonText: {
    fontSize: 13,
    color: '#334155',
    marginBottom: 6,
  },
  dateBlock: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dateText: {
    fontSize: 11.5,
    color: '#64748B',
  },
  actionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  rejectBtn: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#FEE2E2',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  rejectBtnText: {
    color: '#EF4444',
    fontSize: 12.5,
    fontWeight: '700',
  },
  approveBtn: {
    flex: 1,
    height: 36,
    borderRadius: 8,
    backgroundColor: '#10B981',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  approveBtnText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCard: {
    width: '100%',
    maxHeight: '85%',
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  inputLabel: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#475569',
    marginTop: 10,
    marginBottom: 6,
  },
  modalInput: {
    height: 46,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    paddingHorizontal: 12,
    fontSize: 14,
    color: '#0F172A',
    backgroundColor: '#F8FAFC',
  },
  imagePickerRow: {
    flexDirection: 'row',
    gap: 10,
  },
  pickBtn: {
    flex: 1,
    height: 42,
    borderRadius: 8,
    backgroundColor: '#EEF2FF',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  pickBtnText: {
    fontSize: 12.5,
    fontWeight: '600',
    color: '#4F46E5',
  },
  previewContainer: {
    position: 'relative',
    marginTop: 10,
    alignItems: 'center',
  },
  receiptPreview: {
    width: '100%',
    height: 140,
    borderRadius: 10,
  },
  removeImageBtn: {
    position: 'absolute',
    top: 6,
    right: 6,
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
  },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelBtnText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#64748B',
  },
  saveBtn: {
    flex: 1,
    height: 46,
    borderRadius: 10,
    backgroundColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
})
