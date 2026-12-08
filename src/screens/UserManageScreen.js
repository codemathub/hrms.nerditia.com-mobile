import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  TextInput,
  Linking,
  RefreshControl,
  Alert,
  Modal,
  ScrollView,
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import api, { getBaseUrl } from '../api/client'
import { resolveUploadUrl } from '../components/ImagePreviewModal'
import { useAuth } from '../context/AuthContext'
import { useAutoRefresh } from '../context/SyncContext'
import DatePickerModal, { DatePickerField } from '../components/DatePickerModal'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import { TimePickerField } from '../components/TimePickerModal'

const ROLE_LABELS = {
  1: 'Master Admin',
  2: 'Manager',
  3: 'HR Manager',
  4: 'Team Leader',
  5: 'Employee',
  6: 'Graphic Exec',
  7: 'Social Exec',
}

export default function UserManageScreen({ onBack }) {
  const { user, isAdmin, isHR, hasPermission } = useAuth()
  const canManage = hasPermission('manage_users', true)
  const canSeeSalary = hasPermission('view_employee_salary_fields')
  const canManagePolicies = hasPermission('manage_user_policies')

  const [team, setTeam] = useState([])
  const [departments, setDepartments] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all') // 'all' | '1' | '0'

  // Add User Modal
  const [showAddModal, setShowAddModal] = useState(false)
  const [submittingAdd, setSubmittingAdd] = useState(false)
  const [empIdManual, setEmpIdManual] = useState(false)
  const [addForm, setAddForm] = useState({
    employee_id: '',
    login_user_name: '',
    user_name: '',
    user_email: '',
    phone_no: '',
    password: '',
    salary: '0',
    productive_time: '8.0',
    user_type: 5,
    department_id: '',
    designation_id: '',
    designation: '',
    joining_date: '',
    paid_leave_balance: '0',
    bank_name: '',
    account_holder_name: '',
    account_no: '',
    ifsc_code: '',
  })

  // Edit User Modal
  const [showEditModal, setShowEditModal] = useState(false)
  const [editingUser, setEditingUser] = useState(null)
  const [submittingEdit, setSubmittingEdit] = useState(false)
  const [joinDateTarget, setJoinDateTarget] = useState(null) // 'add' | 'edit' | null

  // Admin Reset Password Modal
  const [resetPassTarget, setResetPassTarget] = useState(null)
  const [resetNewPass, setResetNewPass] = useState('')
  const [savingResetPass, setSavingResetPass] = useState(false)

  // Departments & Designations Manager Modal
  const [showDeptModal, setShowDeptModal] = useState(false)
  const [selectedDeptId, setSelectedDeptId] = useState(null)
  const [newDeptName, setNewDeptName] = useState('')
  const [newDesigName, setNewDesigName] = useState('')
  const [savingDept, setSavingDept] = useState(false)

  useEffect(() => {
    fetchUsers()
    if (canManage) {
      fetchDepartments()
    }
  }, [])

  useAutoRefresh(['users'], () => {
    fetchUsers(true)
    if (canManage) fetchDepartments()
  })

  const fetchUsers = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await api.get('/users')
      setTeam(res.data || [])
    } catch (err) {
      console.warn('Users fetch error:', err.message)
    } finally {
      if (!silent) setLoading(false)
      setRefreshing(false)
    }
  }

  const fetchDepartments = async () => {
    try {
      const res = await api.get('/departments')
      const list = res.data || []
      setDepartments(list)
      if (list.length > 0 && !selectedDeptId) setSelectedDeptId(list[0].id)
    } catch {
      // ignore
    }
  }

  const fetchNextEmployeeId = async (deptId, joinDate, userType) => {
    try {
      const params = { user_type: parseInt(userType, 10) || 5 }
      if (deptId) params.department_id = parseInt(deptId, 10)
      if (joinDate) params.joining_date = joinDate
      const res = await api.get('/users/next-employee-id', { params })
      if (res.data?.employee_id) {
        setAddForm((p) => ({ ...p, employee_id: res.data.employee_id }))
      }
    } catch {
      // ignore preview failure
    }
  }

  useEffect(() => {
    if (showAddModal && !empIdManual) {
      fetchNextEmployeeId(addForm.department_id, addForm.joining_date, addForm.user_type)
    }
  }, [showAddModal, addForm.department_id, addForm.joining_date, addForm.user_type, empIdManual])

  const handleAddUser = async () => {
    if (!addForm.user_name.trim() || !addForm.login_user_name.trim()) {
      Alert.alert('Required Fields', 'Please fill Full Name and Login Username.')
      return
    }
    if (!addForm.password.trim() || addForm.password.trim().length < 6) {
      Alert.alert('Password Required', 'Password must be at least 6 characters.')
      return
    }
    if (!addForm.user_email.trim()) {
      Alert.alert('Email Required', 'Please enter a valid email address.')
      return
    }

    setSubmittingAdd(true)
    try {
      await api.post('/users', {
        employee_id: addForm.employee_id.trim() || null,
        login_user_name: addForm.login_user_name.trim(),
        user_name: addForm.user_name.trim(),
        user_email: addForm.user_email.trim(),
        phone_no: addForm.phone_no.trim() || null,
        password: addForm.password.trim(),
        salary: parseFloat(addForm.salary) || 0,
        productive_time: parseFloat(addForm.productive_time) || 8.0,
        user_type: parseInt(addForm.user_type, 10),
        user_status: 1,
        department_id: addForm.department_id ? parseInt(addForm.department_id, 10) : null,
        designation_id: addForm.designation_id ? parseInt(addForm.designation_id, 10) : null,
        designation: addForm.designation.trim() || null,
        joining_date: addForm.joining_date || null,
        paid_leave_balance: parseFloat(addForm.paid_leave_balance) || 0,
        bank_name: addForm.bank_name.trim() || null,
        account_holder_name: addForm.account_holder_name.trim() || null,
        account_no: addForm.account_no.trim() || null,
        ifsc_code: addForm.ifsc_code.trim() || null,
      })
      Alert.alert('User Created', `User ${addForm.user_name} created successfully!`)
      setShowAddModal(false)
      setAddForm({
        employee_id: '',
        login_user_name: '',
        user_name: '',
        user_email: '',
        phone_no: '',
        password: '',
        salary: '0',
        productive_time: '8.0',
        user_type: 5,
        department_id: '',
        designation_id: '',
        designation: '',
        joining_date: '',
        paid_leave_balance: '0',
        bank_name: '',
        account_holder_name: '',
        account_no: '',
        ifsc_code: '',
      })
      fetchUsers()
    } catch (err) {
      Alert.alert('Creation Failed', err.response?.data?.detail || 'Failed to create user.')
    } finally {
      setSubmittingAdd(false)
    }
  }

  const openEditModal = (emp) => {
    setEditingUser({
      user_id: emp.user_id,
      user_name: emp.user_name,
      user_email: emp.user_email,
      phone_no: emp.phone_no || '',
      department_id: emp.department_id ? String(emp.department_id) : '',
      designation_id: emp.designation_id ? String(emp.designation_id) : '',
      designation: emp.designation || '',
      joining_date: emp.joining_date || '',
      salary: String(emp.salary || '0'),
      productive_time: String(emp.productive_time || '8.0'),
      user_type: emp.user_type,
      user_status: emp.user_status,
      paid_leave_balance: String(emp.paid_leave_balance || '0'),
      bank_name: emp.bank_name || '',
      account_holder_name: emp.account_holder_name || '',
      account_no: emp.account_no || '',
      ifsc_code: emp.ifsc_code || '',
      half_first_work_hours:
        emp.half_first_work_hours !== null && emp.half_first_work_hours !== undefined
          ? String(emp.half_first_work_hours)
          : '',
      half_first_start_time: emp.half_first_start_time || '',
      half_first_end_time: emp.half_first_end_time || '',
      half_first_allowed_breaks: emp.half_first_allowed_breaks ?? null,
      half_second_work_hours:
        emp.half_second_work_hours !== null && emp.half_second_work_hours !== undefined
          ? String(emp.half_second_work_hours)
          : '',
      half_second_start_time: emp.half_second_start_time || '',
      half_second_end_time: emp.half_second_end_time || '',
      half_second_allowed_breaks: emp.half_second_allowed_breaks ?? null,
      half_day_ot_buffer_hours:
        emp.half_day_ot_buffer_hours !== null && emp.half_day_ot_buffer_hours !== undefined
          ? String(emp.half_day_ot_buffer_hours)
          : '',
      short_leave_ot_buffer_hours:
        emp.short_leave_ot_buffer_hours !== null && emp.short_leave_ot_buffer_hours !== undefined
          ? String(emp.short_leave_ot_buffer_hours)
          : '',
      short_leave_can_cover:
        emp.short_leave_can_cover !== null && emp.short_leave_can_cover !== undefined
          ? String(emp.short_leave_can_cover)
          : '',
    })
    setShowEditModal(true)
  }

  const handleSaveEdit = async () => {
    if (!editingUser) return
    setSubmittingEdit(true)
    const numOrNull = (v) =>
      v === '' || v === null || v === undefined || Number.isNaN(Number(v)) ? null : parseFloat(v)
    const strOrNull = (v) => (v && String(v).trim() ? String(v).trim() : null)
    try {
      const payload = {}
      if (canManage || editingUser.user_id === user?.user_id) {
        Object.assign(payload, {
          user_name: editingUser.user_name.trim(),
          user_email: editingUser.user_email.trim(),
          phone_no: editingUser.phone_no.trim() || null,
          department_id: editingUser.department_id ? parseInt(editingUser.department_id, 10) : null,
          designation_id: editingUser.designation_id ? parseInt(editingUser.designation_id, 10) : null,
          designation: editingUser.designation.trim() || null,
          joining_date: editingUser.joining_date || null,
          productive_time: parseFloat(editingUser.productive_time) || 8.0,
          user_type: parseInt(editingUser.user_type, 10),
          user_status: parseInt(editingUser.user_status, 10),
          paid_leave_balance: parseFloat(editingUser.paid_leave_balance) || 0,
        })
      }
      if (canSeeSalary) {
        Object.assign(payload, {
          salary: parseFloat(editingUser.salary) || 0,
          bank_name: editingUser.bank_name.trim() || null,
          account_holder_name: editingUser.account_holder_name.trim() || null,
          account_no: editingUser.account_no.trim() || null,
          ifsc_code: editingUser.ifsc_code.trim() || null,
        })
      }
      if (canManagePolicies) {
        Object.assign(payload, {
          half_first_work_hours: numOrNull(editingUser.half_first_work_hours),
          half_first_start_time: strOrNull(editingUser.half_first_start_time),
          half_first_end_time: strOrNull(editingUser.half_first_end_time),
          half_first_allowed_breaks: editingUser.half_first_allowed_breaks,
          half_second_work_hours: numOrNull(editingUser.half_second_work_hours),
          half_second_start_time: strOrNull(editingUser.half_second_start_time),
          half_second_end_time: strOrNull(editingUser.half_second_end_time),
          half_second_allowed_breaks: editingUser.half_second_allowed_breaks,
          half_day_ot_buffer_hours: numOrNull(editingUser.half_day_ot_buffer_hours),
          short_leave_ot_buffer_hours: numOrNull(editingUser.short_leave_ot_buffer_hours),
          short_leave_can_cover:
            editingUser.short_leave_can_cover === '' || editingUser.short_leave_can_cover === null
              ? null
              : parseInt(editingUser.short_leave_can_cover, 10),
        })
      }
      await api.put(`/users/${editingUser.user_id}`, payload)
      Alert.alert('Saved', 'User profile updated successfully.')
      setShowEditModal(false)
      fetchUsers()
    } catch (err) {
      Alert.alert('Update Failed', err.response?.data?.detail || 'Failed to update user.')
    } finally {
      setSubmittingEdit(false)
    }
  }

  const handleAdminResetPass = async () => {
    if (!resetPassTarget || resetNewPass.trim().length < 6) {
      Alert.alert('Validation', 'New password must be at least 6 characters.')
      return
    }
    setSavingResetPass(true)
    try {
      await api.post(`/users/${resetPassTarget.user_id}/reset-password`, {
        new_password: resetNewPass.trim(),
      })
      Alert.alert('Updated', `Password reset for ${resetPassTarget.user_name}.`)
      setResetPassTarget(null)
      setResetNewPass('')
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to reset password.')
    } finally {
      setSavingResetPass(false)
    }
  }

  const handleCreateDept = async () => {
    if (!newDeptName.trim()) return
    setSavingDept(true)
    try {
      await api.post('/departments', { name: newDeptName.trim() })
      setNewDeptName('')
      await fetchDepartments()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to add department.')
    } finally {
      setSavingDept(false)
    }
  }

  const handleDeleteDept = (dept) => {
    Alert.alert('Delete Department', `Delete "${dept.name}" and its designations?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await api.delete(`/departments/${dept.id}`)
            await fetchDepartments()
          } catch (err) {
            Alert.alert('Error', err.response?.data?.detail || 'Failed to delete department.')
          }
        },
      },
    ])
  }

  const handleCreateDesig = async () => {
    if (!selectedDeptId || !newDesigName.trim()) return
    setSavingDept(true)
    try {
      await api.post('/designations', { department_id: selectedDeptId, name: newDesigName.trim() })
      setNewDesigName('')
      await fetchDepartments()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to add designation.')
    } finally {
      setSavingDept(false)
    }
  }

  const handleDeleteDesig = async (desigId) => {
    try {
      await api.delete(`/designations/${desigId}`)
      await fetchDepartments()
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to remove designation.')
    }
  }

  const handleToggleStatus = async (emp) => {
    const nextStatus = emp.user_status === 1 ? 0 : 1
    const action = nextStatus === 1 ? 'Activate' : 'Deactivate'
    Alert.alert(
      `${action} User`,
      `Are you sure you want to ${action.toLowerCase()} ${emp.user_name}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: action,
          style: nextStatus === 0 ? 'destructive' : 'default',
          onPress: async () => {
            try {
              await api.patch(`/users/${emp.user_id}/status`, { user_status: nextStatus })
              fetchUsers()
            } catch (err) {
              Alert.alert('Error', err.response?.data?.detail || 'Could not update status.')
            }
          },
        },
      ]
    )
  }

  const handleDeleteUser = (emp) => {
    Alert.alert(
      'Delete User Record',
      `Permanently delete ${emp.user_name} (${emp.employee_id})? This action cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await api.delete(`/users/${emp.user_id}`)
              Alert.alert('Deleted', 'User removed successfully.')
              fetchUsers()
            } catch (err) {
              Alert.alert('Delete Failed', err.response?.data?.detail || 'Could not delete user.')
            }
          },
        },
      ]
    )
  }

  const filteredTeam = team.filter((emp) => {
    const q = search.toLowerCase()
    const matchesSearch =
      emp.user_name?.toLowerCase().includes(q) ||
      emp.designation?.toLowerCase().includes(q) ||
      emp.employee_id?.toLowerCase().includes(q) ||
      emp.user_email?.toLowerCase().includes(q)

    if (statusFilter === 'all') return matchesSearch
    return matchesSearch && String(emp.user_status) === statusFilter
  })

  const renderEmp = ({ item }) => {
    const isMasterAdminEmp = item.user_type === 1
    const isInactive = item.user_status === 0

    return (
      <View style={[styles.card, isInactive && styles.cardInactive]}>
        <View style={styles.cardHeader}>
          {item.profile_image ? (
            <Image
              source={{ uri: resolveUploadUrl(item.profile_image, getBaseUrl()) }}
              style={[styles.avatar, { borderWidth: 1, borderColor: '#E2E8F0' }]}
            />
          ) : (
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>
                {(item.user_name || 'U').substring(0, 2).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={styles.headerInfo}>
            <View style={styles.nameRow}>
              <Text style={styles.name} numberOfLines={1}>
                {item.user_name}
              </Text>
              <View
                style={[
                  styles.rolePill,
                  isMasterAdminEmp
                    ? styles.rolePillAdmin
                    : item.user_type === 3
                    ? styles.rolePillHR
                    : styles.rolePillEmp,
                ]}
              >
                <Text
                  style={[
                    styles.rolePillText,
                    isMasterAdminEmp
                      ? styles.rolePillTextAdmin
                      : item.user_type === 3
                      ? styles.rolePillTextHR
                      : styles.rolePillTextEmp,
                  ]}
                >
                  {ROLE_LABELS[item.user_type] || 'Employee'}
                </Text>
              </View>
            </View>

            <Text style={styles.role}>
              {item.designation || 'Specialist'} • ID: {item.employee_id}
            </Text>
            {item.login_user_name && (
              <Text style={styles.username}>User: @{item.login_user_name}</Text>
            )}
          </View>
        </View>

        {/* Admin/HR Details Strip */}
        {(canManage || canSeeSalary) && (
          <View style={styles.detailsStrip}>
            {canSeeSalary && (
              <View style={styles.detailItem}>
                <Text style={styles.detailLabel}>Monthly Salary</Text>
                <Text style={styles.detailValue}>
                  ₹{Number(item.salary || 0).toLocaleString('en-IN')}
                </Text>
              </View>
            )}
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Target Shift</Text>
              <Text style={styles.detailValue}>{item.productive_time || 8.0}h/day</Text>
            </View>
            <View style={styles.detailItem}>
              <Text style={styles.detailLabel}>Status</Text>
              <Text
                style={[
                  styles.detailValue,
                  { color: isInactive ? '#EF4444' : '#10B981', fontWeight: '800' },
                ]}
              >
                {isInactive ? 'Inactive' : 'Active'}
              </Text>
            </View>
          </View>
        )}

        {/* Actions Row */}
        <View style={styles.actionsRow}>
          {item.phone_no ? (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => Linking.openURL(`tel:${item.phone_no}`)}
            >
              <Ionicons name="call" size={15} color="#10B981" />
              <Text style={[styles.actionBtnText, { color: '#10B981' }]}>Call</Text>
            </TouchableOpacity>
          ) : null}

          {item.user_email ? (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => Linking.openURL(`mailto:${item.user_email}`)}
            >
              <Ionicons name="mail" size={15} color="#3B82F6" />
              <Text style={[styles.actionBtnText, { color: '#3B82F6' }]}>Email</Text>
            </TouchableOpacity>
          ) : null}

          {canManage && (!isMasterAdminEmp || isAdmin) && (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => openEditModal(item)}
            >
              <Ionicons name="pencil" size={15} color="#4F46E5" />
              <Text style={[styles.actionBtnText, { color: '#4F46E5' }]}>Edit</Text>
            </TouchableOpacity>
          )}

          {isAdmin && (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => {
                setResetPassTarget(item)
                setResetNewPass('')
              }}
            >
              <Ionicons name="key" size={15} color="#0284C7" />
              <Text style={[styles.actionBtnText, { color: '#0284C7' }]}>Pass</Text>
            </TouchableOpacity>
          )}

          {canManage && item.user_id !== user?.user_id && (!isMasterAdminEmp || isAdmin) && (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => handleToggleStatus(item)}
            >
              <Ionicons
                name={isInactive ? 'checkmark-circle' : 'ban'}
                size={15}
                color={isInactive ? '#10B981' : '#F59E0B'}
              />
              <Text
                style={[
                  styles.actionBtnText,
                  { color: isInactive ? '#10B981' : '#F59E0B' },
                ]}
              >
                {isInactive ? 'Enable' : 'Disable'}
              </Text>
            </TouchableOpacity>
          )}

          {isAdmin && item.user_id !== user?.user_id && (
            <TouchableOpacity
              style={styles.actionBtn}
              onPress={() => handleDeleteUser(item)}
            >
              <Ionicons name="trash" size={15} color="#EF4444" />
              <Text style={[styles.actionBtnText, { color: '#EF4444' }]}>Delete</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    )
  }

  return (
    <View style={styles.container}>
      {/* Top Navigation */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.7}>
          <Ionicons name="arrow-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>
          {canManage ? 'Staff Management' : 'Team Directory'}
        </Text>
        {canManage ? (
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <TouchableOpacity
              style={[styles.addUserHeaderBtn, { backgroundColor: '#EEF2FF' }]}
              onPress={() => setShowDeptModal(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="folder-open" size={15} color="#4F46E5" style={{ marginRight: 3 }} />
              <Text style={[styles.addUserHeaderBtnText, { color: '#4F46E5' }]}>Depts</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.addUserHeaderBtn}
              onPress={() => setShowAddModal(true)}
              activeOpacity={0.8}
            >
              <Ionicons name="person-add" size={16} color="#FFFFFF" style={{ marginRight: 4 }} />
              <Text style={styles.addUserHeaderBtnText}>Add</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={{ width: 38 }} />
        )}
      </View>

      {/* Search & Filters */}
      <View style={styles.filterSection}>
        <View style={styles.searchWrap}>
          <Ionicons name="search" size={18} color="#94A3B8" />
          <TextInput
            style={styles.searchInput}
            placeholder="Search name, ID, title, email..."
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

        {canManage && (
          <View style={styles.statusPillsRow}>
            {[
              { id: 'all', label: `All (${team.length})` },
              { id: '1', label: `Active (${team.filter((t) => t.user_status === 1).length})` },
              { id: '0', label: `Inactive (${team.filter((t) => t.user_status === 0).length})` },
            ].map((p) => {
              const active = statusFilter === p.id
              return (
                <TouchableOpacity
                  key={p.id}
                  style={[styles.statusPill, active && styles.statusPillActive]}
                  onPress={() => setStatusFilter(p.id)}
                >
                  <Text style={[styles.statusPillText, active && styles.statusPillTextActive]}>
                    {p.label}
                  </Text>
                </TouchableOpacity>
              )
            })}
          </View>
        )}
      </View>

      {/* Employee List */}
      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color="#4F46E5" />
          <Text style={styles.loadingText}>Loading staff directory...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredTeam}
          keyExtractor={(item) => String(item.user_id || item.employee_id)}
          renderItem={renderEmp}
          contentContainerStyle={styles.list}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchUsers()
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyWrap}>
              <Ionicons name="people-outline" size={48} color="#CBD5E1" />
              <Text style={styles.emptyTitle}>No Staff Found</Text>
              <Text style={styles.emptySub}>No team members match the search query.</Text>
            </View>
          }
        />
      )}

      {/* Modal 1: Add User */}
      <Modal visible={showAddModal} animationType="slide" transparent>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Add New Staff Member</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <Text style={styles.modalInputLabel}>Employee ID (Auto)</Text>
                <TouchableOpacity
                  onPress={() => {
                    setEmpIdManual(false)
                    fetchNextEmployeeId(addForm.department_id, addForm.joining_date, addForm.user_type)
                  }}
                >
                  <Text style={{ fontSize: 12, fontWeight: '700', color: '#4F46E5' }}>Auto-Generate</Text>
                </TouchableOpacity>
              </View>
              <TextInput
                style={styles.modalInput}
                placeholder="Auto-generated (e.g. ND-HR2612-01)"
                value={addForm.employee_id}
                onChangeText={(t) => {
                  setEmpIdManual(Boolean(t.trim()))
                  setAddForm((p) => ({ ...p, employee_id: t }))
                }}
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Full Name *</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. Ramesh Kumar"
                value={addForm.user_name}
                onChangeText={(t) => setAddForm((p) => ({ ...p, user_name: t }))}
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Login Username *</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. ramesh.kumar"
                value={addForm.login_user_name}
                onChangeText={(t) => setAddForm((p) => ({ ...p, login_user_name: t }))}
                autoCapitalize="none"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Login Password *</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="Min 4 characters"
                value={addForm.password}
                onChangeText={(t) => setAddForm((p) => ({ ...p, password: t }))}
                secureTextEntry
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Email Address *</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="ramesh@nerditia.com"
                value={addForm.user_email}
                onChangeText={(t) => setAddForm((p) => ({ ...p, user_email: t }))}
                keyboardType="email-address"
                autoCapitalize="none"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Phone Number</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="+91 9876543210"
                value={addForm.phone_no}
                onChangeText={(t) => setAddForm((p) => ({ ...p, phone_no: t }))}
                keyboardType="phone-pad"
                placeholderTextColor="#94A3B8"
              />

              {/* Role Selection */}
              <Text style={styles.modalInputLabel}>System Role</Text>
              <View style={styles.roleSelectRow}>
                {isAdmin && (
                  <TouchableOpacity
                    style={[styles.roleSelectBtn, addForm.user_type === 1 && styles.roleSelectBtnActive]}
                    onPress={() => setAddForm((p) => ({ ...p, user_type: 1 }))}
                  >
                    <Text style={[styles.roleSelectBtnText, addForm.user_type === 1 && styles.roleSelectBtnTextActive]}>
                      Admin
                    </Text>
                  </TouchableOpacity>
                )}
                <TouchableOpacity
                  style={[styles.roleSelectBtn, addForm.user_type === 3 && styles.roleSelectBtnActive]}
                  onPress={() => setAddForm((p) => ({ ...p, user_type: 3 }))}
                >
                  <Text style={[styles.roleSelectBtnText, addForm.user_type === 3 && styles.roleSelectBtnTextActive]}>
                    HR
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.roleSelectBtn, addForm.user_type === 5 && styles.roleSelectBtnActive]}
                  onPress={() => setAddForm((p) => ({ ...p, user_type: 5 }))}
                >
                  <Text style={[styles.roleSelectBtnText, addForm.user_type === 5 && styles.roleSelectBtnTextActive]}>
                    Employee
                  </Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.modalInputLabel}>Joining Date</Text>
              <DatePickerField
                value={addForm.joining_date}
                placeholder="Pick joining date (optional)"
                onPress={() => setJoinDateTarget('add')}
                style={{ marginBottom: 10 }}
              />

              {departments.length > 0 && (
                <>
                  <Text style={styles.modalInputLabel}>Department</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 38, marginBottom: 8 }} contentContainerStyle={{ gap: 6 }}>
                    {departments.map((d) => {
                      const sel = String(addForm.department_id) === String(d.id)
                      return (
                        <TouchableOpacity
                          key={d.id}
                          onPress={() => setAddForm((p) => ({ ...p, department_id: String(d.id), designation_id: '' }))}
                          style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, backgroundColor: sel ? '#4F46E5' : '#F1F5F9' }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#FFFFFF' : '#334155' }}>{d.name}</Text>
                        </TouchableOpacity>
                      )
                    })}
                  </ScrollView>
                </>
              )}

              <Text style={styles.modalInputLabel}>Designation / Job Title</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="e.g. Senior Backend Developer"
                value={addForm.designation}
                onChangeText={(t) => setAddForm((p) => ({ ...p, designation: t }))}
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Bank Name / Account No / IFSC (Optional)</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="Bank Name"
                value={addForm.bank_name}
                onChangeText={(t) => setAddForm((p) => ({ ...p, bank_name: t }))}
                placeholderTextColor="#94A3B8"
              />
              <TextInput
                style={styles.modalInput}
                placeholder="Account Number"
                value={addForm.account_no}
                onChangeText={(t) => setAddForm((p) => ({ ...p, account_no: t }))}
                placeholderTextColor="#94A3B8"
              />
              <TextInput
                style={styles.modalInput}
                placeholder="IFSC Code"
                value={addForm.ifsc_code}
                onChangeText={(t) => setAddForm((p) => ({ ...p, ifsc_code: t }))}
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Monthly Salary (₹)</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="35000"
                value={addForm.salary}
                onChangeText={(t) => setAddForm((p) => ({ ...p, salary: t }))}
                keyboardType="numeric"
                placeholderTextColor="#94A3B8"
              />

              <Text style={styles.modalInputLabel}>Daily Productive Hours Target</Text>
              <TextInput
                style={styles.modalInput}
                placeholder="8.0"
                value={addForm.productive_time}
                onChangeText={(t) => setAddForm((p) => ({ ...p, productive_time: t }))}
                keyboardType="numeric"
                placeholderTextColor="#94A3B8"
              />

              <TouchableOpacity
                style={styles.modalSubmitBtn}
                onPress={handleAddUser}
                disabled={submittingAdd}
                activeOpacity={0.85}
              >
                {submittingAdd ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.modalSubmitBtnText}>Create User Account</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* Modal 2: Edit User */}
      <Modal visible={showEditModal} animationType="slide" transparent>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Staff Member</Text>
              <TouchableOpacity onPress={() => setShowEditModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            {editingUser && (
              <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
                <Text style={styles.modalInputLabel}>Full Name</Text>
                <TextInput
                  style={styles.modalInput}
                  value={editingUser.user_name}
                  onChangeText={(t) => setEditingUser((p) => ({ ...p, user_name: t }))}
                />

                <Text style={styles.modalInputLabel}>Email Address</Text>
                <TextInput
                  style={styles.modalInput}
                  value={editingUser.user_email}
                  onChangeText={(t) => setEditingUser((p) => ({ ...p, user_email: t }))}
                  keyboardType="email-address"
                />

                <Text style={styles.modalInputLabel}>Phone Number</Text>
                <TextInput
                  style={styles.modalInput}
                  value={editingUser.phone_no}
                  onChangeText={(t) => setEditingUser((p) => ({ ...p, phone_no: t }))}
                  keyboardType="phone-pad"
                />

                <Text style={styles.modalInputLabel}>Designation</Text>
                <TextInput
                  style={styles.modalInput}
                  value={editingUser.designation}
                  onChangeText={(t) => setEditingUser((p) => ({ ...p, designation: t }))}
                />

                {canManage && (
                  <>
                    <Text style={styles.modalInputLabel}>Monthly Salary (₹)</Text>
                    <TextInput
                      style={styles.modalInput}
                      value={editingUser.salary}
                      onChangeText={(t) => setEditingUser((p) => ({ ...p, salary: t }))}
                      keyboardType="numeric"
                    />

                    <Text style={styles.modalInputLabel}>Daily Productive Hours</Text>
                    <TextInput
                      style={styles.modalInput}
                      value={editingUser.productive_time}
                      onChangeText={(t) => setEditingUser((p) => ({ ...p, productive_time: t }))}
                      keyboardType="numeric"
                    />

                    {canManagePolicies && (
                    <View style={{ backgroundColor: '#F8FAFC', borderRadius: 10, padding: 12, marginTop: 8, marginBottom: 8, borderWidth: 1, borderColor: '#E2E8F0' }}>
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <Text style={{ fontSize: 13, fontWeight: '800', color: '#0F172A' }}>
                          Policy Overrides (Optional)
                        </Text>
                        <TouchableOpacity
                          onPress={() =>
                            setEditingUser((p) => ({
                              ...p,
                              half_first_work_hours: '',
                              half_first_start_time: '',
                              half_first_end_time: '',
                              half_first_allowed_breaks: null,
                              half_second_work_hours: '',
                              half_second_start_time: '',
                              half_second_end_time: '',
                              half_second_allowed_breaks: null,
                              half_day_ot_buffer_hours: '',
                              short_leave_ot_buffer_hours: '',
                              short_leave_can_cover: '',
                            }))
                          }
                        >
                          <Text style={{ fontSize: 11, fontWeight: '700', color: '#4F46E5' }}>Reset Default</Text>
                        </TouchableOpacity>
                      </View>

                      <View style={{ flexDirection: 'row', gap: 8 }}>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.modalInputLabel, { fontSize: 11 }]}>Half-Day Buffer (0=OT)</Text>
                          <TextInput
                            style={[styles.modalInput, { marginBottom: 6 }]}
                            placeholder="Default"
                            placeholderTextColor="#94A3B8"
                            keyboardType="numeric"
                            value={editingUser.half_day_ot_buffer_hours}
                            onChangeText={(t) => setEditingUser((p) => ({ ...p, half_day_ot_buffer_hours: t }))}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={[styles.modalInputLabel, { fontSize: 11 }]}>Short Leave Buffer</Text>
                          <TextInput
                            style={[styles.modalInput, { marginBottom: 6 }]}
                            placeholder="Default"
                            placeholderTextColor="#94A3B8"
                            keyboardType="numeric"
                            value={editingUser.short_leave_ot_buffer_hours}
                            onChangeText={(t) => setEditingUser((p) => ({ ...p, short_leave_ot_buffer_hours: t }))}
                          />
                        </View>
                      </View>

                      <Text style={[styles.modalInputLabel, { fontSize: 11 }]}>Short Leave Cover Policy</Text>
                      <View style={{ flexDirection: 'row', gap: 6, marginBottom: 8 }}>
                        {[
                          { id: '', label: 'Default' },
                          { id: '1', label: 'Allow Cover' },
                          { id: '0', label: 'No Cover' },
                        ].map((opt) => {
                          const active = editingUser.short_leave_can_cover === opt.id
                          return (
                            <TouchableOpacity
                              key={opt.label}
                              onPress={() => setEditingUser((p) => ({ ...p, short_leave_can_cover: opt.id }))}
                              style={[
                                styles.statusPill,
                                active && { backgroundColor: '#4F46E5' },
                                { flex: 1, alignItems: 'center' },
                              ]}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: active ? '#FFFFFF' : '#475569' }}>
                                {opt.label}
                              </Text>
                            </TouchableOpacity>
                          )
                        })}
                      </View>

                      {[
                        {
                          label: '1st Half Work (Hrs / From / To)',
                          hF: 'half_first_work_hours',
                          sF: 'half_first_start_time',
                          eF: 'half_first_end_time',
                          bF: 'half_first_allowed_breaks',
                        },
                        {
                          label: '2nd Half Work (Hrs / From / To)',
                          hF: 'half_second_work_hours',
                          sF: 'half_second_start_time',
                          eF: 'half_second_end_time',
                          bF: 'half_second_allowed_breaks',
                        },
                      ].map((hc) => {
                        const isCust = editingUser[hc.bF] !== null && editingUser[hc.bF] !== undefined
                        const brkSet = new Set(
                          String(editingUser[hc.bF] || '')
                            .split(',')
                            .map((s) => s.trim().toLowerCase())
                            .filter(Boolean)
                        )
                        return (
                          <View key={hc.hF} style={{ marginTop: 6, paddingTop: 6, borderTopWidth: 1, borderTopColor: '#E2E8F0' }}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: '#334155', marginBottom: 4 }}>{hc.label}</Text>
                            <View style={{ flexDirection: 'row', gap: 6 }}>
                              <TextInput
                                style={[styles.modalInput, { flex: 1, marginBottom: 4 }]}
                                placeholder="Hrs"
                                placeholderTextColor="#94A3B8"
                                keyboardType="numeric"
                                value={editingUser[hc.hF]}
                                onChangeText={(t) => setEditingUser((p) => ({ ...p, [hc.hF]: t }))}
                              />
                              <TimePickerField
                                value={editingUser[hc.sF]}
                                placeholder="09:30"
                                title="Half-Day Start (24-Hour)"
                                onChange={(t) => setEditingUser((p) => ({ ...p, [hc.sF]: t }))}
                                style={{ flex: 1, marginBottom: 4 }}
                              />
                              <TimePickerField
                                value={editingUser[hc.eF]}
                                placeholder="13:30"
                                title="Half-Day End (24-Hour)"
                                onChange={(t) => setEditingUser((p) => ({ ...p, [hc.eF]: t }))}
                                style={{ flex: 1, marginBottom: 4 }}
                              />
                            </View>
                            <TouchableOpacity
                              onPress={() =>
                                setEditingUser((p) => ({ ...p, [hc.bF]: isCust ? null : '' }))
                              }
                              style={{ marginBottom: 4 }}
                            >
                              <Text style={{ fontSize: 11, fontWeight: '700', color: '#4F46E5' }}>
                                {isCust ? 'Breaks: Custom (Tap for Company Default)' : 'Breaks: Company Default (Tap to Customize)'}
                              </Text>
                            </TouchableOpacity>
                            {isCust && (
                              <View style={{ flexDirection: 'row', gap: 6 }}>
                                {[
                                  { key: 'lunch', label: 'Lunch' },
                                  { key: 'power1', label: 'P1' },
                                  { key: 'power2', label: 'P2' },
                                ].map((bOpt) => {
                                  const act = brkSet.has(bOpt.key)
                                  return (
                                    <TouchableOpacity
                                      key={bOpt.key}
                                      onPress={() => {
                                        const next = new Set(brkSet)
                                        if (next.has(bOpt.key)) next.delete(bOpt.key)
                                        else next.add(bOpt.key)
                                        setEditingUser((p) => ({
                                          ...p,
                                          [hc.bF]: ['lunch', 'power1', 'power2'].filter((k) => next.has(k)).join(','),
                                        }))
                                      }}
                                      style={[styles.statusPill, act && { backgroundColor: '#4F46E5' }]}
                                    >
                                      <Text style={{ fontSize: 11, fontWeight: '700', color: act ? '#FFFFFF' : '#475569' }}>
                                        {bOpt.label}
                                      </Text>
                                    </TouchableOpacity>
                                  )
                                })}
                              </View>
                            )}
                          </View>
                        )
                      })}
                    </View>
                    )}
                  </>
                )}

                <TouchableOpacity
                  style={styles.modalSubmitBtn}
                  onPress={handleSaveEdit}
                  disabled={submittingEdit}
                  activeOpacity={0.85}
                >
                  {submittingEdit ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Update User Details</Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* Modal 3: Master Admin Reset Password */}
      <Modal visible={Boolean(resetPassTarget)} transparent animationType="fade" onRequestClose={() => setResetPassTarget(null)}>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={[styles.modalCard, { maxHeight: '50%' }]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Reset Password — {resetPassTarget?.user_name}</Text>
              <TouchableOpacity onPress={() => setResetPassTarget(null)}>
                <Ionicons name="close" size={22} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalInputLabel}>New Password (min 6 chars)</Text>
              <TextInput
                style={styles.modalInput}
                secureTextEntry
                placeholder="Enter new password"
                value={resetNewPass}
                onChangeText={setResetNewPass}
              />
              <TouchableOpacity style={styles.modalSubmitBtn} onPress={handleAdminResetPass} disabled={savingResetPass}>
                {savingResetPass ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Text style={styles.modalSubmitBtnText}>Update Password</Text>}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* Modal 4: Departments & Designations Manager */}
      <Modal visible={showDeptModal} transparent animationType="slide" onRequestClose={() => setShowDeptModal(false)}>
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Departments &amp; Designations</Text>
              <TouchableOpacity onPress={() => setShowDeptModal(false)}>
                <Ionicons name="close" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>
            <ScrollView contentContainerStyle={styles.modalScroll} keyboardShouldPersistTaps="handled">
              <Text style={styles.modalInputLabel}>Add Department</Text>
              <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
                <TextInput
                  style={[styles.modalInput, { flex: 1, marginBottom: 0 }]}
                  placeholder="Department name..."
                  value={newDeptName}
                  onChangeText={setNewDeptName}
                />
                <TouchableOpacity style={[styles.addUserHeaderBtn, { paddingHorizontal: 14 }]} onPress={handleCreateDept} disabled={savingDept}>
                  <Text style={styles.addUserHeaderBtnText}>Add</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.modalInputLabel}>Select Department</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginBottom: 12 }}>
                {departments.map((d) => {
                  const sel = d.id === selectedDeptId
                  return (
                    <View key={d.id} style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: sel ? '#4F46E5' : '#F1F5F9', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6, gap: 6 }}>
                      <TouchableOpacity onPress={() => setSelectedDeptId(d.id)}>
                        <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#FFFFFF' : '#334155' }}>{d.name}</Text>
                      </TouchableOpacity>
                      {isAdmin && (
                        <TouchableOpacity onPress={() => handleDeleteDept(d)}>
                          <Ionicons name="close-circle" size={15} color={sel ? '#FCA5A5' : '#EF4444'} />
                        </TouchableOpacity>
                      )}
                    </View>
                  )
                })}
              </View>

              {selectedDeptId && (
                <>
                  <Text style={styles.modalInputLabel}>Add Designation</Text>
                  <View style={{ flexDirection: 'row', gap: 8, marginBottom: 10 }}>
                    <TextInput
                      style={[styles.modalInput, { flex: 1, marginBottom: 0 }]}
                      placeholder="Designation title..."
                      value={newDesigName}
                      onChangeText={setNewDesigName}
                    />
                    <TouchableOpacity style={[styles.addUserHeaderBtn, { paddingHorizontal: 14 }]} onPress={handleCreateDesig} disabled={savingDept}>
                      <Text style={styles.addUserHeaderBtnText}>Add</Text>
                    </TouchableOpacity>
                  </View>
                  {(departments.find((d) => d.id === selectedDeptId)?.designations || []).map((desig) => (
                    <View key={desig.id} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#F1F5F9' }}>
                      <Text style={{ fontSize: 13, fontWeight: '600', color: '#0F172A' }}>{desig.name}</Text>
                      <TouchableOpacity onPress={() => handleDeleteDesig(desig.id)}>
                        <Ionicons name="trash-outline" size={16} color="#EF4444" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <DatePickerModal
        visible={Boolean(joinDateTarget)}
        value={joinDateTarget === 'add' ? addForm.joining_date : editingUser?.joining_date || ''}
        title="Select Joining Date"
        allowClear
        onSelect={(d) => {
          if (joinDateTarget === 'add') setAddForm((p) => ({ ...p, joining_date: d }))
          else if (editingUser) setEditingUser((p) => ({ ...p, joining_date: d }))
        }}
        onClear={() => {
          if (joinDateTarget === 'add') setAddForm((p) => ({ ...p, joining_date: '' }))
          else if (editingUser) setEditingUser((p) => ({ ...p, joining_date: '' }))
        }}
        onClose={() => setJoinDateTarget(null)}
      />
    </View>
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
  addUserHeaderBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#4F46E5',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  addUserHeaderBtnText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 13,
  },
  filterSection: {
    padding: 16,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 42,
  },
  searchInput: {
    flex: 1,
    marginLeft: 8,
    fontSize: 14,
    color: '#0F172A',
  },
  statusPillsRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  statusPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  statusPillActive: {
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  statusPillText: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
  },
  statusPillTextActive: {
    color: '#4F46E5',
    fontWeight: '800',
  },
  list: {
    padding: 16,
    paddingBottom: 40,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardInactive: {
    opacity: 0.65,
    backgroundColor: '#F8FAFC',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    justifyContent: 'center',
    alignItems: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: '800',
    color: '#4F46E5',
  },
  headerInfo: {
    flex: 1,
    marginLeft: 12,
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
  rolePill: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
    marginLeft: 6,
  },
  rolePillAdmin: {
    backgroundColor: '#FEF3C7',
  },
  rolePillTextAdmin: {
    color: '#D97706',
    fontSize: 11,
    fontWeight: '800',
  },
  rolePillHR: {
    backgroundColor: '#F3E8FF',
  },
  rolePillTextHR: {
    color: '#9333EA',
    fontSize: 11,
    fontWeight: '800',
  },
  rolePillEmp: {
    backgroundColor: '#EFF6FF',
  },
  rolePillTextEmp: {
    color: '#2563EB',
    fontSize: 11,
    fontWeight: '800',
  },
  role: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
  },
  username: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 1,
  },
  detailsStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 10,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#F1F5F9',
  },
  detailItem: {
    alignItems: 'center',
  },
  detailLabel: {
    fontSize: 10,
    color: '#94A3B8',
    textTransform: 'uppercase',
    fontWeight: '700',
  },
  detailValue: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0F172A',
    marginTop: 2,
  },
  actionsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  actionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  actionBtnText: {
    fontSize: 12,
    fontWeight: '700',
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
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    maxHeight: '90%',
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  modalScroll: {
    paddingBottom: 24,
  },
  modalInputLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    marginTop: 10,
  },
  modalInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: '#0F172A',
  },
  roleSelectRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  roleSelectBtn: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  roleSelectBtnActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4F46E5',
  },
  roleSelectBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#475569',
  },
  roleSelectBtnTextActive: {
    color: '#FFFFFF',
  },
  modalSubmitBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 20,
  },
  modalSubmitBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
})
