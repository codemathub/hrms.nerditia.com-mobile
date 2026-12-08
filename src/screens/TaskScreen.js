import React, { useState, useEffect } from 'react'
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Modal,
  TextInput,
  ScrollView,
  Image,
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
  resolveUploadUrl,
} from '../components/ImagePreviewModal'
import DatePickerModal, { DatePickerField } from '../components/DatePickerModal'
import { getLocalDateString } from '../utils/date'
import { useToast } from '../context/ToastContext'
import { ListSkeleton } from '../components/Skeleton'

export default function TaskScreen({ onBack, initialParams }) {
  const { isAdmin, hasPermission } = useAuth()
  const toast = useToast()
  const canSeeAll = hasPermission('manage_tasks', true)

  const [activeTab, setActiveTab] = useState(() => {
    if (isAdmin) return 'all'
    if (initialParams?.type === 'task_submitted' && canSeeAll) return 'all'
    return 'my'
  }) // 'my' or 'all'
  const effectiveTab = isAdmin ? 'all' : activeTab
  const [statusFilter, setStatusFilter] = useState('') // '' = all
  const [search, setSearch] = useState('')
  const [tasks, setTasks] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [actionBusy, setActionBusy] = useState(false)

  // Add Task Modal state (Admin / HR / Manager)
  const [showAddModal, setShowAddModal] = useState(false)
  const [staffList, setStaffList] = useState([])
  const [newTaskTitle, setNewTaskTitle] = useState('')
  const [newTaskDesc, setNewTaskDesc] = useState('')
  const [newTaskAssignee, setNewTaskAssignee] = useState('')
  const [newTaskDueDate, setNewTaskDueDate] = useState(() => getLocalDateString())
  const [showDueDatePicker, setShowDueDatePicker] = useState(false)
  const [newTaskImage, setNewTaskImage] = useState(null)
  const [creatingTask, setCreatingTask] = useState(false)

  // View Modal state
  const [selectedTask, setSelectedTask] = useState(null)
  const [showViewModal, setShowViewModal] = useState(false)
  const [previewImage, setPreviewImage] = useState(null)

  // Submit Modal state
  const [submitTaskTarget, setSubmitTaskTarget] = useState(null)
  const [showSubmitModal, setShowSubmitModal] = useState(false)
  const [submitNote, setSubmitNote] = useState('')
  const [submitLink, setSubmitLink] = useState('')
  const [submitImage, setSubmitImage] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // Revision Modal state (Admin/Manager)
  const [revisionTaskTarget, setRevisionTaskTarget] = useState(null)
  const [showRevisionModal, setShowRevisionModal] = useState(false)
  const [revisionNote, setRevisionNote] = useState('')
  const [revisionImage, setRevisionImage] = useState(null)
  const [sendingRevision, setSendingRevision] = useState(false)

  // Edit Task Modal state (Admin / HR / Manager)
  const [showEditModal, setShowEditModal] = useState(false)
  const [editTaskTarget, setEditTaskTarget] = useState(null)
  const [editTitle, setEditTitle] = useState('')
  const [editDesc, setEditDesc] = useState('')
  const [editAssignee, setEditAssignee] = useState('')
  const [editDueDate, setEditDueDate] = useState('')
  const [showEditDuePicker, setShowEditDuePicker] = useState(false)
  const [editStatus, setEditStatus] = useState('assigned')
  const [savingEdit, setSavingEdit] = useState(false)

  useEffect(() => {
    fetchTasks()
  }, [effectiveTab, statusFilter])

  useEffect(() => {
    const refId = initialParams?.referenceId
    if (!refId) return
    api.get(`/tasks/${refId}`).then((res) => {
      if (res.data) {
        setSelectedTask(res.data)
        setShowViewModal(true)
      }
    }).catch(() => {})
  }, [initialParams?.referenceId])

  useAutoRefresh(['tasks'], () => fetchTasks(false))

  const openAddTaskModal = async () => {
    setNewTaskTitle('')
    setNewTaskDesc('')
    setNewTaskDueDate(getLocalDateString())
    setNewTaskImage(null)
    setShowAddModal(true)
    if (staffList.length === 0) {
      try {
        const res = await api.get('/users?status=1')
        const emps = (res.data || []).filter((u) => u.user_type !== 1)
        setStaffList(emps)
        if (emps.length > 0) setNewTaskAssignee(emps[0].employee_id)
      } catch {}
    }
  }

  const handleCreateTask = async () => {
    if (!newTaskTitle.trim()) {
      Alert.alert('Required', 'Please enter a task title.')
      return
    }
    if (!newTaskAssignee) {
      Alert.alert('Required', 'Please select an employee to assign.')
      return
    }
    setCreatingTask(true)
    try {
      const fd = new FormData()
      fd.append('task_title', newTaskTitle.trim())
      fd.append('task_description', newTaskDesc.trim())
      fd.append('assigned_to', newTaskAssignee)
      if (newTaskDueDate.trim()) fd.append('due_date', newTaskDueDate.trim())
      if (newTaskImage) {
        fd.append('files', {
          uri: newTaskImage.uri,
          name: newTaskImage.name,
          type: newTaskImage.type,
        })
      }
      await api.post('/tasks', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      Alert.alert('Task Created', `Assigned "${newTaskTitle.trim()}" successfully!`)
      setShowAddModal(false)
      fetchTasks(false)
    } catch (err) {
      Alert.alert('Error', err.response?.data?.detail || 'Failed to create task.')
    } finally {
      setCreatingTask(false)
    }
  }

  const openEditTaskModal = async (task) => {
    setEditTaskTarget(task)
    setEditTitle(task.task_title || '')
    setEditDesc(task.task_description || '')
    setEditAssignee(task.assigned_to || '')
    setEditDueDate(task.due_date || '')
    setEditStatus(task.status || 'assigned')
    setShowEditModal(true)
    if (staffList.length === 0) {
      try {
        const res = await api.get('/users?status=1')
        setStaffList((res.data || []).filter((u) => u.user_type !== 1))
      } catch {}
    }
  }

  const handleSaveEditTask = async () => {
    if (!editTaskTarget || !editTitle.trim()) {
      Alert.alert('Required', 'Task title is required.')
      return
    }
    setSavingEdit(true)
    try {
      const fd = new FormData()
      fd.append('task_title', editTitle.trim())
      fd.append('task_description', editDesc.trim())
      fd.append('assigned_to', editAssignee || '')
      if (editDueDate.trim()) fd.append('due_date', editDueDate.trim())
      fd.append('status', editStatus)
      await api.put(`/tasks/${editTaskTarget.task_id}`, fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      toast.success(`Task #${editTaskTarget.task_id} updated.`, 'Saved')
      setShowEditModal(false)
      setShowViewModal(false)
      fetchTasks(false)
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not update task.', 'Update Failed')
    } finally {
      setSavingEdit(false)
    }
  }

  const fetchTasks = async (showLoading = true) => {
    if (showLoading) setLoading(true)
    try {
      const endpoint = effectiveTab === 'all' && canSeeAll ? '/tasks' : '/tasks/my'
      const params = {}
      if (statusFilter) params.status = statusFilter
      const res = await api.get(endpoint, { params })
      setTasks(res.data || [])
    } catch (err) {
      console.warn('Task fetch error:', err.message)
    } finally {
      if (showLoading) setLoading(false)
      setRefreshing(false)
    }
  }

  // Quick Start Task: sets status to 'in_progress'
  const handleStartTask = async (task) => {
    setActionBusy(true)
    try {
      await api.patch(`/tasks/${task.task_id}/status`, { status: 'in_progress' })
      toast.success(`Task #${task.task_id} is now In Progress!`, 'Task Started')
      fetchTasks(false)
      if (selectedTask?.task_id === task.task_id) {
        setSelectedTask((prev) => ({ ...prev, status: 'in_progress' }))
      }
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to start task.')
    } finally {
      setActionBusy(false)
    }
  }

  // Quick Mark Complete (Admin/Manager)
  const handleCompleteTask = async (task) => {
    Alert.alert(
      'Complete Task',
      `Mark task #${task.task_id} "${task.task_title}" as Completed?`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Complete',
          onPress: async () => {
            setActionBusy(true)
            try {
              await api.patch(`/tasks/${task.task_id}/status`, { status: 'completed' })
              toast.success(`Task #${task.task_id} marked Completed!`)
              fetchTasks(false)
              setShowViewModal(false)
            } catch (err) {
              toast.error(err.response?.data?.detail || 'Failed to complete task.')
            } finally {
              setActionBusy(false)
            }
          },
        },
      ]
    )
  }

  // Open Submit Modal for a task
  const handleOpenSubmit = (task) => {
    setSubmitTaskTarget(task)
    setSubmitNote('')
    setSubmitLink('')
    setSubmitImage(null)
    setShowSubmitModal(true)
  }

  // Pick Proof Image (Camera or Library)
  const handlePickProofImage = async (useCamera = false) => {
    try {
      let result
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
          toast.warning('Camera permission required.', 'Permission Denied')
          return
        }
        result = await ImagePicker.launchCameraAsync({ quality: 0.8 })
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 })
      }

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const asset = result.assets[0]
        const filename = asset.uri.split('/').pop() || 'proof.jpg'
        const match = /\.(\w+)$/.exec(filename)
        const type = match ? `image/${match[1]}` : 'image/jpeg'
        setSubmitImage({
          uri: asset.uri,
          name: filename,
          type,
        })
      }
    } catch (err) {
      console.warn('Image picker error:', err)
    }
  }

  // Submit Task with Proof (Files, Link, Note)
  const handleSendSubmission = async () => {
    if (!submitTaskTarget) return
    setSubmitting(true)
    try {
      const formData = new FormData()
      if (submitNote.trim()) {
        formData.append('submission_note', submitNote.trim())
      }
      if (submitLink.trim()) {
        formData.append('proof_link', submitLink.trim())
      }
      if (submitImage) {
        formData.append('files', {
          uri: submitImage.uri,
          name: submitImage.name,
          type: submitImage.type,
        })
      }

      await api.post(`/tasks/${submitTaskTarget.task_id}/submit`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })

      toast.success(`Task #${submitTaskTarget.task_id} submitted for review with proof!`, 'Task Submitted')
      setShowSubmitModal(false)
      setShowViewModal(false)
      fetchTasks(false)
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to submit task.', 'Submission Error')
    } finally {
      setSubmitting(false)
    }
  }

  // Open Revision Modal for Admin/Manager
  const handleOpenRevision = (task) => {
    setRevisionTaskTarget(task)
    setRevisionNote('')
    setRevisionImage(null)
    setShowRevisionModal(true)
  }

  // Send Revision Request
  const handleSendRevision = async () => {
    if (!revisionTaskTarget) return
    if (!revisionNote.trim()) {
      toast.warning('Please enter revision instructions.', 'Required')
      return
    }
    setSendingRevision(true)
    try {
      const formData = new FormData()
      formData.append('revision_note', revisionNote.trim())
      if (revisionImage) {
        formData.append('files', {
          uri: revisionImage.uri,
          name: revisionImage.name,
          type: revisionImage.type,
        })
      }

      await api.patch(`/tasks/${revisionTaskTarget.task_id}/revision`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })

      toast.success(`Task #${revisionTaskTarget.task_id} sent back for revision!`, 'Revision Sent')
      setShowRevisionModal(false)
      setShowViewModal(false)
      fetchTasks(false)
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Failed to send revision.')
    } finally {
      setSendingRevision(false)
    }
  }

  // Helper for Status Badge styling matching Web
  const getStatusBadgeStyle = (status) => {
    switch (status) {
      case 'completed':
        return { bg: '#DCFCE7', text: '#15803D', label: 'Completed' }
      case 'in_progress':
        return { bg: '#DBEAFE', text: '#1D4ED8', label: 'In Progress' }
      case 'submitted':
        return { bg: '#F3E8FF', text: '#7E22CE', label: 'Submitted' }
      case 'revision':
        return { bg: '#FEE2E2', text: '#DC2626', label: 'Revision' }
      default:
        return { bg: '#F1F5F9', text: '#475569', label: 'Assigned' }
    }
  }

  const renderTask = ({ item }) => {
    const statusInfo = getStatusBadgeStyle(item.status)
    const isCompleted = item.status === 'completed'
    const isSubmitted = item.status === 'submitted'
    const isInProgress = item.status === 'in_progress'
    const isAssigned = item.status === 'assigned' || item.status === 'pending'
    const isRevision = item.status === 'revision'

    return (
      <View style={styles.card}>
        {/* Card Header: ID, Title & Status Badge */}
        <View style={styles.cardHeader}>
          <View style={styles.idTitleWrap}>
            <Text style={styles.taskIdText}>#{item.task_id}</Text>
            <Text style={styles.taskTitle} numberOfLines={2}>
              {item.task_title}
            </Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusInfo.bg }]}>
            <Text style={[styles.statusBadgeText, { color: statusInfo.text }]}>
              {statusInfo.label}
            </Text>
          </View>
        </View>

        {/* Task Description snippet */}
        {item.task_description && (
          <Text style={styles.descText} numberOfLines={2}>
            {item.task_description}
          </Text>
        )}

        {/* Meta Info Row: Due Date & Assignee */}
        <View style={styles.metaRow}>
          <View style={styles.metaItem}>
            <Ionicons name="calendar-outline" size={13} color="#64748B" />
            <Text style={styles.metaText}>
              Due: {item.due_date || 'Ongoing'}
            </Text>
          </View>
          {item.assigned_to_name && (
            <View style={styles.metaItem}>
              <Ionicons name="person-outline" size={13} color="#4F46E5" />
              <Text style={styles.assigneeText}>{item.assigned_to_name}</Text>
            </View>
          )}
          {item.documents && item.documents.length > 0 && (
            <View style={styles.metaItem}>
              <Ionicons name="attach" size={14} color="#059669" />
              <Text style={[styles.metaText, { color: '#059669', fontWeight: '700' }]}>
                {item.documents.length} Proof
              </Text>
            </View>
          )}
        </View>

        {/* Action Buttons Row — 100% Matching Web table actions */}
        <View style={styles.actionsRow}>
          {/* 1. View Button (Always Available) */}
          <TouchableOpacity
            style={styles.actionBtnView}
            onPress={() => {
              setSelectedTask(item)
              setShowViewModal(true)
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="eye-outline" size={14} color="#0284C7" />
            <Text style={styles.actionBtnViewText}>View</Text>
          </TouchableOpacity>

          {/* 2. Employee Start Button (If Assigned & non-Admin) */}
          {!isAdmin && isAssigned && !isCompleted && (
            <TouchableOpacity
              style={styles.actionBtnStart}
              onPress={() => handleStartTask(item)}
              disabled={actionBusy}
              activeOpacity={0.8}
            >
              <Ionicons name="play" size={13} color="#FFFFFF" />
              <Text style={styles.actionBtnStartText}>Start</Text>
            </TouchableOpacity>
          )}

          {/* 3. Employee Submit Button (If In Progress or Revision & non-Admin) */}
          {!isAdmin && (isInProgress || isRevision) && (
            <TouchableOpacity
              style={styles.actionBtnSubmit}
              onPress={() => handleOpenSubmit(item)}
              activeOpacity={0.8}
            >
              <Ionicons name="checkmark-circle" size={14} color="#FFFFFF" />
              <Text style={styles.actionBtnSubmitText}>Submit</Text>
            </TouchableOpacity>
          )}

          {/* 4. Admin Direct Actions */}
          {canSeeAll && isSubmitted && (
            <>
              <TouchableOpacity
                style={styles.actionBtnComplete}
                onPress={() => handleCompleteTask(item)}
                activeOpacity={0.8}
              >
                <Ionicons name="checkmark" size={14} color="#FFFFFF" />
                <Text style={styles.actionBtnCompleteText}>Complete</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.actionBtnRevision}
                onPress={() => handleOpenRevision(item)}
                activeOpacity={0.8}
              >
                <Ionicons name="repeat" size={13} color="#DC2626" />
                <Text style={styles.actionBtnRevisionText}>Revision</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    )
  }

  const statusFilters = [
    { key: '', label: 'All Statuses' },
    { key: 'assigned', label: 'Assigned' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'submitted', label: 'Submitted' },
    { key: 'revision', label: 'Revision' },
    { key: 'completed', label: 'Completed' },
  ]

  const filteredTasks = tasks.filter((t) => {
    const q = search.toLowerCase()
    if (!q) return true
    return (
      String(t.task_id).includes(q) ||
      (t.task_title || '').toLowerCase().includes(q) ||
      (t.assigned_to_name || '').toLowerCase().includes(q) ||
      (t.assigned_to || '').toLowerCase().includes(q)
    )
  })

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>{isAdmin ? 'All Company Tasks' : 'Assigned Tasks'}</Text>
        {canSeeAll ? (
          <TouchableOpacity
            style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#4F46E5', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, gap: 3 }}
            onPress={openAddTaskModal}
            activeOpacity={0.85}
          >
            <Ionicons name="add" size={16} color="#FFFFFF" />
            <Text style={{ fontSize: 12, fontWeight: '700', color: '#FFFFFF' }}>Add</Text>
          </TouchableOpacity>
        ) : (
          <View style={{ width: 40 }} />
        )}
      </View>

      {/* Tabs ONLY for HR/Manager (Master Admin views strictly All Company Tasks) */}
      {!isAdmin && canSeeAll && (
        <View style={styles.tabBar}>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'my' && styles.tabItemActive]}
            onPress={() => setActiveTab('my')}
          >
            <Text style={[styles.tabText, activeTab === 'my' && styles.tabTextActive]}>
              My Tasks
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.tabItem, activeTab === 'all' && styles.tabItemActive]}
            onPress={() => setActiveTab('all')}
          >
            <Text style={[styles.tabText, activeTab === 'all' && styles.tabTextActive]}>
              All Company Tasks
            </Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Search Bar + Filter Horizontal Pills (matches Web All Tasks Screenshot) */}
      <View style={styles.filterBar}>
        <View style={{ paddingHorizontal: 16, marginBottom: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: '#F8FAFC', borderRadius: 10, paddingHorizontal: 12, height: 38, borderWidth: 1, borderColor: '#E2E8F0' }}>
            <Ionicons name="search" size={17} color="#94A3B8" />
            <TextInput
              style={{ flex: 1, marginLeft: 8, fontSize: 13.5, color: '#0F172A' }}
              placeholder="Search tasks or assignee..."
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
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterScroll}>
          {statusFilters.map((f) => (
            <TouchableOpacity
              key={f.key}
              style={[styles.filterChip, statusFilter === f.key && styles.filterChipActive]}
              onPress={() => setStatusFilter(f.key)}
            >
              <Text style={[styles.filterChipText, statusFilter === f.key && styles.filterChipTextActive]}>
                {f.label}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {loading && !refreshing ? (
        <ListSkeleton count={5} />
      ) : (
        <FlatList
          data={filteredTasks}
          keyExtractor={(item) => String(item.task_id)}
          renderItem={renderTask}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => {
                setRefreshing(true)
                fetchTasks(true)
              }}
            />
          }
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Ionicons name="checkbox-outline" size={48} color="#94A3B8" />
              <Text style={styles.emptyTitle}>No tasks found</Text>
              <Text style={styles.emptySub}>
                {statusFilter ? `No tasks with status "${statusFilter}".` : 'Assigned tasks will appear here.'}
              </Text>
            </View>
          }
        />
      )}

      {/* =========================================================================
          1. TASK DETAIL MODAL (Matching TaskSingleView.jsx)
          ========================================================================= */}
      <Modal visible={showViewModal} transparent animationType="slide">
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCardLarge}>
            {selectedTask && (
              <>
                <View style={styles.modalHeaderRow}>
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <Text style={styles.modalTaskId}>Task #{selectedTask.task_id}</Text>
                    <Text style={styles.modalTaskTitle}>{selectedTask.task_title}</Text>
                  </View>
                  <TouchableOpacity onPress={() => setShowViewModal(false)}>
                    <Ionicons name="close-circle" size={26} color="#94A3B8" />
                  </TouchableOpacity>
                </View>

                <ScrollView style={styles.modalBodyScroll} keyboardShouldPersistTaps="handled">
                  {/* Enterprise Workflow Progress Stepper */}
                  <View style={styles.stepperRow}>
                    {[
                      { key: 'assigned', label: 'Assigned' },
                      { key: 'in_progress', label: 'Working' },
                      { key: 'submitted', label: 'Review' },
                      {
                        key: selectedTask.status === 'revision' ? 'revision' : 'completed',
                        label: selectedTask.status === 'revision' ? 'Revision' : 'Done',
                      },
                    ].map((step, i, arr) => {
                      const order = { assigned: 0, in_progress: 1, submitted: 2, revision: 3, completed: 3 }
                      const currIdx = order[selectedTask.status] ?? 0
                      const active = i <= currIdx
                      const isRevStep = step.key === 'revision' && selectedTask.status === 'revision'
                      const dotColor = isRevStep ? '#DC2626' : active ? '#4F46E5' : '#CBD5E1'
                      return (
                        <React.Fragment key={step.key}>
                          <View style={styles.stepItem}>
                            <View style={[styles.stepDot, { backgroundColor: dotColor }]}>
                              <Ionicons
                                name={isRevStep ? 'repeat' : active ? 'checkmark' : 'ellipse'}
                                size={10}
                                color="#FFFFFF"
                              />
                            </View>
                            <Text
                              style={[
                                styles.stepLabel,
                                active && { color: isRevStep ? '#DC2626' : '#312E81', fontWeight: '700' },
                              ]}
                            >
                              {step.label}
                            </Text>
                          </View>
                          {i < arr.length - 1 && (
                            <View
                              style={[
                                styles.stepLine,
                                { backgroundColor: i < currIdx ? '#4F46E5' : '#E2E8F0' },
                              ]}
                            />
                          )}
                        </React.Fragment>
                      )
                    })}
                  </View>

                  {/* Status & Dates Strip */}
                  <View style={styles.modalMetaStrip}>
                    <View style={styles.modalMetaBlock}>
                      <Text style={styles.modalMetaLabel}>Status</Text>
                      <View style={[styles.statusBadge, { backgroundColor: getStatusBadgeStyle(selectedTask.status).bg }]}>
                        <Text style={[styles.statusBadgeText, { color: getStatusBadgeStyle(selectedTask.status).text }]}>
                          {getStatusBadgeStyle(selectedTask.status).label}
                        </Text>
                      </View>
                    </View>
                    <View style={styles.modalMetaBlock}>
                      <Text style={styles.modalMetaLabel}>Due Date</Text>
                      <Text style={styles.modalMetaVal}>{selectedTask.due_date || 'No deadline'}</Text>
                    </View>
                    <View style={styles.modalMetaBlock}>
                      <Text style={styles.modalMetaLabel}>Assigned To</Text>
                      <Text style={styles.modalMetaVal}>{selectedTask.assigned_to_name || selectedTask.assigned_to || 'Unassigned'}</Text>
                    </View>
                  </View>

                  {/* Description */}
                  <Text style={styles.modalSectionHeading}>Description</Text>
                  <View style={styles.modalDescBox}>
                    <Text style={styles.modalDescText}>
                      {selectedTask.task_description || 'No detailed instructions provided.'}
                    </Text>
                  </View>

                  {/* Revision Note & Reference Attachments (if any) */}
                  {(selectedTask.revision_note || (selectedTask.revision_documents && selectedTask.revision_documents.length > 0)) && (
                    <View style={styles.revisionWarningBox}>
                      <View style={styles.revisionWarningHeader}>
                        <Ionicons name="warning" size={16} color="#DC2626" />
                        <Text style={styles.revisionWarningTitle}>Revision Requested</Text>
                      </View>
                      {selectedTask.revision_note ? (
                        <Text style={styles.revisionWarningText}>{selectedTask.revision_note}</Text>
                      ) : null}
                      {selectedTask.revision_documents && selectedTask.revision_documents.length > 0 && (
                        <View style={{ marginTop: 8, gap: 6 }}>
                          <Text style={{ fontSize: 11.5, fontWeight: '700', color: '#991B1B' }}>
                            Revision Reference Files ({selectedTask.revision_documents.length})
                          </Text>
                          {selectedTask.revision_documents.map((doc, idx) => {
                            const isLink = doc.startsWith('http://') || doc.startsWith('https://')
                            const isImg = isImageFile(doc)
                            const fullUrl = resolveUploadUrl(doc, getBaseUrl())
                            return (
                              <TouchableOpacity
                                key={`rev-${idx}`}
                                style={[styles.docItemRow, { borderColor: '#FECACA', backgroundColor: '#FFFFFF' }]}
                                onPress={() => openAttachment(doc, getBaseUrl(), setPreviewImage)}
                                activeOpacity={0.8}
                              >
                                {isImg ? (
                                  <Image
                                    source={{ uri: fullUrl }}
                                    style={{ width: 40, height: 40, borderRadius: 6, backgroundColor: '#FEE2E2' }}
                                  />
                                ) : (
                                  <Ionicons name={isLink ? 'link' : 'document-attach'} size={18} color="#DC2626" />
                                )}
                                <Text style={[styles.docItemText, { color: '#7F1D1D' }]} numberOfLines={2}>
                                  {isLink ? doc : doc.split('/').pop()}
                                </Text>
                                <Ionicons name={isImg ? 'expand-outline' : 'open-outline'} size={16} color="#DC2626" />
                              </TouchableOpacity>
                            )
                          })}
                        </View>
                      )}
                    </View>
                  )}

                  {/* Attached Documents / Proof Links */}
                  <Text style={styles.modalSectionHeading}>Documents &amp; Proof</Text>
                  {selectedTask.documents && selectedTask.documents.length > 0 ? (
                    <View style={styles.documentsWrap}>
                      {selectedTask.documents.map((doc, idx) => {
                        const isLink = doc.startsWith('http://') || doc.startsWith('https://')
                        const isImg = isImageFile(doc)
                        const fullUrl = resolveUploadUrl(doc, getBaseUrl())

                        return (
                          <TouchableOpacity
                            key={idx}
                            style={styles.docItemRow}
                            onPress={() => openAttachment(doc, getBaseUrl(), setPreviewImage)}
                            activeOpacity={0.8}
                          >
                            {isImg ? (
                              <Image
                                source={{ uri: fullUrl }}
                                style={{ width: 44, height: 44, borderRadius: 6, backgroundColor: '#E2E8F0' }}
                              />
                            ) : (
                              <Ionicons
                                name={isLink ? 'link' : 'document-attach'}
                                size={18}
                                color="#4F46E5"
                              />
                            )}
                            <Text style={styles.docItemText} numberOfLines={2}>
                              {isLink ? doc : doc.split('/').pop()}
                            </Text>
                            <Ionicons
                              name={isImg ? 'expand-outline' : 'open-outline'}
                              size={16}
                              color="#4F46E5"
                            />
                          </TouchableOpacity>
                        )
                      })}
                    </View>
                  ) : (
                    <Text style={styles.noDocText}>No proof or documents attached yet.</Text>
                  )}
                </ScrollView>

                {/* Modal Footer Actions */}
                <View style={styles.modalFooterActions}>
                  {!isAdmin && selectedTask.status === 'assigned' && (
                    <TouchableOpacity
                      style={styles.modalActionStart}
                      onPress={() => handleStartTask(selectedTask)}
                    >
                      <Ionicons name="play" size={16} color="#FFFFFF" />
                      <Text style={styles.modalActionBtnText}>Start Task</Text>
                    </TouchableOpacity>
                  )}

                  {!isAdmin && (selectedTask.status === 'in_progress' || selectedTask.status === 'revision') && (
                    <TouchableOpacity
                      style={styles.modalActionSubmit}
                      onPress={() => handleOpenSubmit(selectedTask)}
                    >
                      <Ionicons name="cloud-upload" size={16} color="#FFFFFF" />
                      <Text style={styles.modalActionBtnText}>Submit Task Proof</Text>
                    </TouchableOpacity>
                  )}

                  {canSeeAll && (
                    <TouchableOpacity
                      style={[styles.modalActionRevision, { borderColor: '#C7D2FE', backgroundColor: '#EEF2FF' }]}
                      onPress={() => openEditTaskModal(selectedTask)}
                    >
                      <Ionicons name="pencil" size={16} color="#4F46E5" />
                      <Text style={[styles.modalActionRevisionText, { color: '#4F46E5' }]}>Edit Task</Text>
                    </TouchableOpacity>
                  )}

                  {canSeeAll && selectedTask.status !== 'completed' && (
                    <>
                      <TouchableOpacity
                        style={styles.modalActionComplete}
                        onPress={() => handleCompleteTask(selectedTask)}
                      >
                        <Ionicons name="checkmark-done" size={16} color="#FFFFFF" />
                        <Text style={styles.modalActionBtnText}>Mark Completed</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.modalActionRevision}
                        onPress={() => handleOpenRevision(selectedTask)}
                      >
                        <Ionicons name="repeat" size={16} color="#DC2626" />
                        <Text style={styles.modalActionRevisionText}>Send Revision</Text>
                      </TouchableOpacity>
                    </>
                  )}
                </View>
              </>
            )}
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* =========================================================================
          2. SUBMIT TASK MODAL (Proof Image / Link / Notes)
          ========================================================================= */}
      <Modal visible={showSubmitModal} transparent animationType="slide">
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTaskTitle}>Submit Task Proof</Text>
                <Text style={styles.modalTaskId}>
                  Task #{submitTaskTarget?.task_id}: {submitTaskTarget?.task_title}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowSubmitModal(false)}>
                <Ionicons name="close-circle" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              {/* Document / Drive Link */}
              <Text style={styles.inputLabel}>Document / Drive / GitHub Link (Optional)</Text>
              <TextInput
                style={styles.textInput}
                placeholder="https://drive.google.com/..."
                value={submitLink}
                onChangeText={setSubmitLink}
                autoCapitalize="none"
              />

              {/* Submission Notes */}
              <Text style={styles.inputLabel}>Work Summary / Notes (Optional)</Text>
              <TextInput
                style={[styles.textInput, { height: 75 }]}
                placeholder="Brief summary of work completed..."
                value={submitNote}
                onChangeText={setSubmitNote}
                multiline
              />

              {/* Attach Proof Screenshot / Photo */}
              <Text style={styles.inputLabel}>Attach Proof Image / Screenshot</Text>
              <View style={styles.imagePickerRow}>
                <TouchableOpacity
                  style={styles.pickImgBtn}
                  onPress={() => handlePickProofImage(false)}
                >
                  <Ionicons name="images-outline" size={18} color="#4F46E5" />
                  <Text style={styles.pickImgBtnText}>Gallery</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.pickImgBtn}
                  onPress={() => handlePickProofImage(true)}
                >
                  <Ionicons name="camera-outline" size={18} color="#4F46E5" />
                  <Text style={styles.pickImgBtnText}>Camera</Text>
                </TouchableOpacity>
              </View>

              {submitImage && (
                <View style={styles.previewImageWrap}>
                  <Image source={{ uri: submitImage.uri }} style={styles.previewImage} />
                  <TouchableOpacity
                    style={styles.removeImgBtn}
                    onPress={() => setSubmitImage(null)}
                  >
                    <Ionicons name="trash" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>

            <View style={styles.modalActionButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowSubmitModal(false)}
                disabled={submitting}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmSubmitBtn}
                onPress={handleSendSubmission}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmSubmitBtnText}>Submit Task</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* =========================================================================
          3. REVISION MODAL (Admin/Manager Instructions)
          ========================================================================= */}
      <Modal visible={showRevisionModal} transparent animationType="slide">
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <View>
                <Text style={styles.modalTaskTitle}>Request Revision</Text>
                <Text style={styles.modalTaskId}>
                  Task #{revisionTaskTarget?.task_id}: {revisionTaskTarget?.task_title}
                </Text>
              </View>
              <TouchableOpacity onPress={() => setShowRevisionModal(false)}>
                <Ionicons name="close-circle" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Revision Instructions *</Text>
              <TextInput
                style={[styles.textInput, { height: 90 }]}
                placeholder="Explain required changes or corrections..."
                value={revisionNote}
                onChangeText={setRevisionNote}
                multiline
              />

              <Text style={styles.inputLabel}>Attach Reference Image / Markup (Optional)</Text>
              <View style={styles.imagePickerRow}>
                <TouchableOpacity
                  style={styles.pickImgBtn}
                  onPress={async () => {
                    const res = await ImagePicker.launchImageLibraryAsync({ quality: 0.8 })
                    if (!res.canceled && res.assets?.[0]) {
                      const asset = res.assets[0]
                      const filename = asset.uri.split('/').pop() || 'revision.jpg'
                      const match = /\.(\w+)$/.exec(filename)
                      setRevisionImage({ uri: asset.uri, name: filename, type: match ? `image/${match[1]}` : 'image/jpeg' })
                    }
                  }}
                >
                  <Ionicons name="images-outline" size={18} color="#4F46E5" />
                  <Text style={styles.pickImgBtnText}>Gallery</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.pickImgBtn}
                  onPress={async () => {
                    const { status } = await ImagePicker.requestCameraPermissionsAsync()
                    if (status !== 'granted') {
                      toast.warning('Camera permission required.', 'Permission Denied')
                      return
                    }
                    const res = await ImagePicker.launchCameraAsync({ quality: 0.8 })
                    if (!res.canceled && res.assets?.[0]) {
                      const asset = res.assets[0]
                      const filename = asset.uri.split('/').pop() || 'revision.jpg'
                      const match = /\.(\w+)$/.exec(filename)
                      setRevisionImage({ uri: asset.uri, name: filename, type: match ? `image/${match[1]}` : 'image/jpeg' })
                    }
                  }}
                >
                  <Ionicons name="camera-outline" size={18} color="#4F46E5" />
                  <Text style={styles.pickImgBtnText}>Camera</Text>
                </TouchableOpacity>
              </View>

              {revisionImage && (
                <View style={styles.previewImageWrap}>
                  <Image source={{ uri: revisionImage.uri }} style={styles.previewImage} />
                  <TouchableOpacity
                    style={styles.removeImgBtn}
                    onPress={() => setRevisionImage(null)}
                  >
                    <Ionicons name="trash" size={16} color="#FFFFFF" />
                  </TouchableOpacity>
                </View>
              )}
            </ScrollView>

            <View style={styles.modalActionButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowRevisionModal(false)}
                disabled={sendingRevision}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmRevisionBtn}
                onPress={handleSendRevision}
                disabled={sendingRevision}
              >
                {sendingRevision ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmRevisionBtnText}>Send Revision</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      {/* =========================================================================
          4. ADD NEW TASK MODAL (Admin / HR / Manager — matches Web '+ Add Task')
          ========================================================================= */}
      <Modal visible={showAddModal} transparent animationType="slide">
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCardLarge}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTaskTitle}>Add New Task</Text>
              <TouchableOpacity onPress={() => setShowAddModal(false)}>
                <Ionicons name="close-circle" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ maxHeight: 420 }} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Task Title *</Text>
              <TextInput
                style={styles.textInput}
                placeholder="Enter task title..."
                value={newTaskTitle}
                onChangeText={setNewTaskTitle}
              />

              <Text style={styles.inputLabel}>Assign To *</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 4 }}>
                <View style={{ flexDirection: 'row', gap: 6 }}>
                  {staffList.map((u) => {
                    const isSel = newTaskAssignee === u.employee_id
                    return (
                      <TouchableOpacity
                        key={u.employee_id}
                        onPress={() => setNewTaskAssignee(u.employee_id)}
                        style={{
                          paddingHorizontal: 10,
                          paddingVertical: 6,
                          borderRadius: 8,
                          borderWidth: 1,
                          borderColor: isSel ? '#4F46E5' : '#CBD5E1',
                          backgroundColor: isSel ? '#EEF2FF' : '#F8FAFC',
                        }}
                      >
                        <Text style={{ fontSize: 12, fontWeight: '700', color: isSel ? '#4F46E5' : '#475569' }}>
                          {u.user_name}
                        </Text>
                      </TouchableOpacity>
                    )
                  })}
                </View>
              </ScrollView>

              <Text style={styles.inputLabel}>Due Date</Text>
              <DatePickerField
                value={newTaskDueDate}
                placeholder="Select Due Date"
                onPress={() => setShowDueDatePicker(true)}
              />

              <Text style={styles.inputLabel}>Description &amp; Instructions</Text>
              <TextInput
                style={[styles.textInput, { height: 80, textAlignVertical: 'top' }]}
                placeholder="Task details..."
                value={newTaskDesc}
                onChangeText={setNewTaskDesc}
                multiline
              />
            </ScrollView>

            <View style={styles.modalActionButtons}>
              <TouchableOpacity
                style={styles.cancelBtn}
                onPress={() => setShowAddModal(false)}
                disabled={creatingTask}
              >
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.confirmSubmitBtn}
                onPress={handleCreateTask}
                disabled={creatingTask}
              >
                {creatingTask ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={styles.confirmSubmitBtnText}>Create Task</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <ImagePreviewModal
        imageUrl={previewImage}
        title="Task Attachment Preview"
        onClose={() => setPreviewImage(null)}
      />

      <DatePickerModal
        visible={showDueDatePicker}
        value={newTaskDueDate}
        title="Select Due Date"
        allowClear
        onSelect={setNewTaskDueDate}
        onClear={() => setNewTaskDueDate('')}
        onClose={() => setShowDueDatePicker(false)}
      />

      {/* Edit Task Modal */}
      <Modal visible={showEditModal} transparent animationType="slide">
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeaderRow}>
              <Text style={styles.modalTaskTitle}>Edit Task #{editTaskTarget?.task_id}</Text>
              <TouchableOpacity onPress={() => setShowEditModal(false)}>
                <Ionicons name="close-circle" size={24} color="#94A3B8" />
              </TouchableOpacity>
            </View>
            <ScrollView style={{ maxHeight: 380 }} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Title *</Text>
              <TextInput style={styles.textInput} value={editTitle} onChangeText={setEditTitle} />
              <Text style={styles.inputLabel}>Assign To</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ maxHeight: 40, marginBottom: 10 }} contentContainerStyle={{ gap: 6 }}>
                {staffList.map((u) => {
                  const sel = editAssignee === u.employee_id
                  return (
                    <TouchableOpacity
                      key={u.employee_id}
                      onPress={() => setEditAssignee(u.employee_id)}
                      style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: sel ? '#4F46E5' : '#F1F5F9' }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: '700', color: sel ? '#FFFFFF' : '#334155' }}>
                        {u.user_name}
                      </Text>
                    </TouchableOpacity>
                  )
                })}
              </ScrollView>
              <Text style={styles.inputLabel}>Due Date</Text>
              <DatePickerField value={editDueDate} placeholder="Tap to pick due date" onPress={() => setShowEditDuePicker(true)} style={{ marginBottom: 10 }} />
              <Text style={styles.inputLabel}>Description</Text>
              <TextInput style={[styles.textInput, { height: 80 }]} multiline value={editDesc} onChangeText={setEditDesc} />
            </ScrollView>
            <View style={styles.modalActionButtons}>
              <TouchableOpacity style={styles.cancelBtn} onPress={() => setShowEditModal(false)} disabled={savingEdit}>
                <Text style={styles.cancelBtnText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.confirmSubmitBtn} onPress={handleSaveEditTask} disabled={savingEdit}>
                {savingEdit ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Text style={styles.confirmSubmitBtnText}>Save Changes</Text>}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardModalOverlay>
      </Modal>

      <DatePickerModal
        visible={showEditDuePicker}
        value={editDueDate}
        title="Select Due Date"
        allowClear
        onSelect={setEditDueDate}
        onClear={() => setEditDueDate('')}
        onClose={() => setShowEditDuePicker(false)}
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
    paddingBottom: 12,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  backBtn: {
    padding: 6,
  },
  topTitle: {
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
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  tabItemActive: {
    backgroundColor: '#EEF2FF',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  tabTextActive: {
    color: '#4F46E5',
    fontWeight: '700',
  },
  filterBar: {
    paddingVertical: 10,
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  filterScroll: {
    paddingHorizontal: 16,
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    backgroundColor: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  filterChipActive: {
    backgroundColor: '#4F46E5',
    borderColor: '#4338CA',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#64748B',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  listContent: {
    padding: 16,
    paddingBottom: 36,
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 8,
    gap: 8,
  },
  idTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  taskIdText: {
    fontSize: 14,
    fontWeight: '800',
    color: '#4F46E5',
    marginTop: 1,
  },
  taskTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
    lineHeight: 20,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '800',
  },
  descText: {
    fontSize: 13,
    color: '#64748B',
    lineHeight: 18,
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#F8FAFC',
    paddingTop: 10,
    marginBottom: 12,
    flexWrap: 'wrap',
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  metaText: {
    fontSize: 11.5,
    color: '#64748B',
    fontWeight: '500',
  },
  assigneeText: {
    fontSize: 11.5,
    color: '#4F46E5',
    fontWeight: '700',
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  actionBtnView: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#0284C7',
    backgroundColor: '#F0F9FF',
  },
  actionBtnViewText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#0284C7',
  },
  actionBtnStart: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#F59E0B',
  },
  actionBtnStartText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionBtnSubmit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#10B981',
  },
  actionBtnSubmitText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionBtnComplete: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#15803D',
  },
  actionBtnCompleteText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  actionBtnRevision: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#DC2626',
    backgroundColor: '#FEF2F2',
  },
  actionBtnRevisionText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#DC2626',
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
    fontWeight: '500',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 48,
  },
  emptyTitle: {
    marginTop: 12,
    fontSize: 15,
    fontWeight: '800',
    color: '#0F172A',
  },
  emptySub: {
    fontSize: 13,
    color: '#94A3B8',
    marginTop: 4,
    textAlign: 'center',
  },

  /* Modals */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalCardLarge: {
    width: '100%',
    maxHeight: '85%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  modalCard: {
    width: '100%',
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 6,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  modalTaskId: {
    fontSize: 12,
    fontWeight: '800',
    color: '#4F46E5',
    textTransform: 'uppercase',
  },
  modalTaskTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    marginTop: 2,
  },
  modalBodyScroll: {
    marginBottom: 14,
  },
  modalMetaStrip: {
    flexDirection: 'row',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    marginBottom: 14,
  },
  modalMetaBlock: {
    flex: 1,
    alignItems: 'center',
  },
  modalMetaLabel: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '700',
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  modalMetaVal: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  modalSectionHeading: {
    fontSize: 13,
    fontWeight: '800',
    color: '#0F172A',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  modalDescBox: {
    backgroundColor: '#F8FAFC',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    marginBottom: 14,
  },
  modalDescText: {
    fontSize: 13.5,
    color: '#334155',
    lineHeight: 20,
  },
  revisionWarningBox: {
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#FECACA',
    marginBottom: 14,
  },
  revisionWarningHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  revisionWarningTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: '#DC2626',
  },
  revisionWarningText: {
    fontSize: 12.5,
    color: '#991B1B',
    lineHeight: 18,
  },
  documentsWrap: {
    gap: 6,
    marginBottom: 14,
  },
  docItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#EEF2FF',
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  docItemText: {
    fontSize: 12,
    color: '#4F46E5',
    fontWeight: '600',
    flex: 1,
  },
  noDocText: {
    fontSize: 12.5,
    color: '#94A3B8',
    fontStyle: 'italic',
    marginBottom: 14,
  },
  modalFooterActions: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    flexWrap: 'wrap',
  },
  modalActionStart: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#F59E0B',
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalActionSubmit: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#10B981',
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalActionComplete: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#15803D',
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalActionRevision: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#DC2626',
    paddingVertical: 10,
    borderRadius: 10,
  },
  modalActionBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  modalActionRevisionText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#DC2626',
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
    marginTop: 8,
  },
  textInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: '#0F172A',
  },
  imagePickerRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
  },
  pickImgBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    backgroundColor: '#EEF2FF',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  pickImgBtnText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: '#4F46E5',
  },
  previewImageWrap: {
    marginTop: 10,
    position: 'relative',
    alignSelf: 'flex-start',
  },
  previewImage: {
    width: 100,
    height: 100,
    borderRadius: 10,
  },
  removeImgBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    backgroundColor: 'rgba(220, 38, 38, 0.85)',
    padding: 4,
    borderRadius: 6,
  },
  modalActionButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 16,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
  },
  cancelBtn: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
  },
  cancelBtnText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#64748B',
  },
  confirmSubmitBtn: {
    backgroundColor: '#10B981',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  confirmSubmitBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  confirmRevisionBtn: {
    backgroundColor: '#DC2626',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 8,
  },
  confirmRevisionBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  stepItem: {
    alignItems: 'center',
    gap: 4,
  },
  stepDot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  stepLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: '#64748B',
  },
  stepLine: {
    flex: 1,
    height: 2,
    marginHorizontal: 4,
    marginBottom: 14,
  },
})
