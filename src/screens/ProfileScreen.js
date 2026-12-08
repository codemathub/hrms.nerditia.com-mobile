import React, { useState } from 'react'
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  ActivityIndicator,
  Modal,
  Image,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import * as ImagePicker from 'expo-image-picker'
import { useAuth } from '../context/AuthContext'
import api, { getBaseUrl } from '../api/client'
import { resolveUploadUrl } from '../components/ImagePreviewModal'
import { KeyboardModalOverlay } from '../components/KeyboardModalOverlay'
import { useConfirm, useToast } from '../context/ToastContext'

export default function ProfileScreen({ onBack }) {
  const { user, isAdmin, logout, refreshUser } = useAuth()
  const toast = useToast()
  const confirm = useConfirm()

  // Edit Profile modal state
  const [showEditModal, setShowEditModal] = useState(false)
  const [editName, setEditName] = useState(user?.user_name || '')
  const [editEmail, setEditEmail] = useState(user?.user_email || '')
  const [editPhone, setEditPhone] = useState(user?.phone_no || '')
  const [savingProfile, setSavingProfile] = useState(false)
  const [uploadingPhoto, setUploadingPhoto] = useState(false)

  // Password reset state
  const [currPass, setCurrPass] = useState('')
  const [newPass, setNewPass] = useState('')
  const [changingPass, setChangingPass] = useState(false)

  const handlePickAndUploadPhoto = async (useCamera = false) => {
    try {
      let result
      if (useCamera) {
        const { status } = await ImagePicker.requestCameraPermissionsAsync()
        if (status !== 'granted') {
          toast.warning('Camera permission required.', 'Permission Denied')
          return
        }
        result = await ImagePicker.launchCameraAsync({ quality: 0.8, allowsEditing: true, aspect: [1, 1] })
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ quality: 0.8, allowsEditing: true, aspect: [1, 1] })
      }
      if (result.canceled || !result.assets?.[0]) return
      const asset = result.assets[0]
      const filename = asset.uri.split('/').pop() || 'profile.jpg'
      const match = /\.(\w+)$/.exec(filename)
      const type = match ? `image/${match[1]}` : 'image/jpeg'

      setUploadingPhoto(true)
      const fd = new FormData()
      fd.append('file', { uri: asset.uri, name: filename, type })
      await api.post('/auth/profile/upload-image', fd, {
        headers: { 'Content-Type': 'multipart/form-data' },
      })
      await refreshUser()
      toast.success('Profile photo updated!')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not upload profile photo.')
    } finally {
      setUploadingPhoto(false)
    }
  }

  const handleOpenEditModal = () => {
    setEditName(user?.user_name || '')
    setEditEmail(user?.user_email || '')
    setEditPhone(user?.phone_no || '')
    setShowEditModal(true)
  }

  const handleSaveProfile = async () => {
    if (!editName.trim() || !editEmail.trim()) {
      toast.warning('Name and Email are required.', 'Required')
      return
    }
    setSavingProfile(true)
    try {
      await api.put('/auth/profile', {
        user_name: editName.trim(),
        user_email: editEmail.trim(),
        phone_no: editPhone.trim() || null,
      })
      await refreshUser()
      setShowEditModal(false)
      toast.success('Profile information updated successfully!')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not update profile.', 'Update Failed')
    } finally {
      setSavingProfile(false)
    }
  }

  const handleChangePassword = async () => {
    if (!isAdmin && !currPass.trim()) {
      toast.warning('Please enter your current password.', 'Validation')
      return
    }
    if (!newPass.trim() || newPass.trim().length < 6) {
      toast.warning('New password must be at least 6 characters.', 'Validation')
      return
    }
    setChangingPass(true)
    try {
      await api.post(`/users/${user.user_id}/reset-password`, {
        current_password: currPass.trim() || null,
        new_password: newPass.trim(),
      })
      toast.success('Password updated successfully!')
      setCurrPass('')
      setNewPass('')
    } catch (err) {
      toast.error(err.response?.data?.detail || 'Could not change password.', 'Failed')
    } finally {
      setChangingPass(false)
    }
  }

  const handleLogout = async () => {
    const ok = await confirm({
      title: 'Sign Out',
      message: 'Are you sure you want to log out of Nerditia HRMS?',
      confirmText: 'Log Out',
      cancelText: 'Cancel',
      tone: 'danger',
    })
    if (ok) logout()
  }

  const getRoleLabel = (role) => {
    if (role === 1) return 'Master Administrator'
    if (role === 2) return 'Operations Manager'
    if (role === 3) return 'Human Resources (HR)'
    return 'Employee'
  }

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack}>
          <Ionicons name="chevron-back" size={24} color="#0F172A" />
        </TouchableOpacity>
        <Text style={styles.topTitle}>Profile &amp; Settings</Text>
        <TouchableOpacity style={styles.editHeaderBtn} onPress={handleOpenEditModal}>
          <Ionicons name="create-outline" size={20} color="#4F46E5" />
        </TouchableOpacity>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} keyboardShouldPersistTaps="handled">
        {/* Profile Card */}
        <View style={styles.profileCard}>
          <TouchableOpacity
            style={styles.avatarWrap}
            onPress={() => handlePickAndUploadPhoto(false)}
            disabled={uploadingPhoto}
            activeOpacity={0.85}
          >
            {user?.profile_image ? (
              <Image
                source={{ uri: resolveUploadUrl(user.profile_image, getBaseUrl()) }}
                style={styles.avatarLargeImg}
              />
            ) : (
              <View style={styles.avatarLarge}>
                <Text style={styles.avatarLargeText}>
                  {(user?.user_name || 'U').substring(0, 2).toUpperCase()}
                </Text>
              </View>
            )}
            <View style={styles.avatarCamBadge}>
              {uploadingPhoto ? (
                <ActivityIndicator size={11} color="#FFFFFF" />
              ) : (
                <Ionicons name="camera" size={13} color="#FFFFFF" />
              )}
            </View>
          </TouchableOpacity>
          <Text style={styles.profileName}>{user?.user_name}</Text>
          <Text style={styles.profileRole}>{user?.designation || 'Specialist'}</Text>
          <View style={styles.roleBadge}>
            <Text style={styles.roleBadgeText}>{getRoleLabel(user?.user_type)}</Text>
          </View>

          {/* Quick Edit Profile Button */}
          <TouchableOpacity style={styles.editProfilePillBtn} onPress={handleOpenEditModal} activeOpacity={0.8}>
            <Ionicons name="create-outline" size={15} color="#4F46E5" />
            <Text style={styles.editProfilePillText}>Edit Profile</Text>
          </TouchableOpacity>

          <View style={styles.detailsGrid}>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Employee ID</Text>
              <Text style={styles.detailVal}>{user?.employee_id}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Email</Text>
              <Text style={styles.detailVal}>{user?.user_email}</Text>
            </View>
            <View style={styles.detailRow}>
              <Text style={styles.detailLabel}>Phone</Text>
              <Text style={styles.detailVal}>{user?.phone_no || '--'}</Text>
            </View>
            {!isAdmin && (
              <>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Target Daily Hours</Text>
                  <Text style={styles.detailVal}>{user?.productive_time} hrs</Text>
                </View>
                <View style={styles.detailRow}>
                  <Text style={styles.detailLabel}>Paid Leave Balance</Text>
                  <Text style={styles.detailVal}>{user?.paid_leave_balance} days</Text>
                </View>
              </>
            )}
          </View>
        </View>

        {/* Change Password Card */}
        <View style={styles.card}>
          <Text style={styles.cardHeaderTitle}>Security &amp; Password</Text>
          <Text style={styles.cardHeaderSubtitle}>Update your account password</Text>

          <Text style={styles.inputLabel}>
            {isAdmin ? 'Current Password (Optional for Admin)' : 'Current Password *'}
          </Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            placeholder="••••••••"
            value={currPass}
            onChangeText={setCurrPass}
          />

          <Text style={styles.inputLabel}>New Password *</Text>
          <TextInput
            style={styles.input}
            secureTextEntry
            placeholder="At least 6 characters"
            value={newPass}
            onChangeText={setNewPass}
          />

          <TouchableOpacity
            style={styles.primaryBtn}
            onPress={handleChangePassword}
            disabled={changingPass}
          >
            {changingPass ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <Text style={styles.primaryBtnText}>Update Password</Text>
            )}
          </TouchableOpacity>
        </View>

        {/* Logout Button */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout}>
          <Ionicons name="log-out-outline" size={20} color="#EF4444" />
          <Text style={styles.logoutBtnText}>Sign Out from Nerditia HRMS</Text>
        </TouchableOpacity>
      </ScrollView>

      {/* Edit Profile Modal */}
      <Modal visible={showEditModal} transparent animationType="slide">
        <KeyboardModalOverlay style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile Information</Text>
              <TouchableOpacity onPress={() => setShowEditModal(false)}>
                <Ionicons name="close-circle-outline" size={24} color="#64748B" />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <Text style={styles.inputLabel}>Profile Photo</Text>
              <View style={{ flexDirection: 'row', gap: 10, marginBottom: 4 }}>
                <TouchableOpacity
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#EEF2FF', paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#C7D2FE' }}
                  onPress={() => handlePickAndUploadPhoto(false)}
                  disabled={uploadingPhoto}
                >
                  <Ionicons name="images-outline" size={16} color="#4F46E5" />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#4F46E5' }}>Gallery</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#EEF2FF', paddingVertical: 10, borderRadius: 10, borderWidth: 1, borderColor: '#C7D2FE' }}
                  onPress={() => handlePickAndUploadPhoto(true)}
                  disabled={uploadingPhoto}
                >
                  <Ionicons name="camera-outline" size={16} color="#4F46E5" />
                  <Text style={{ fontSize: 13, fontWeight: '700', color: '#4F46E5' }}>Camera</Text>
                </TouchableOpacity>
              </View>

              <Text style={styles.inputLabel}>Full Name *</Text>
              <TextInput
                style={styles.input}
                value={editName}
                onChangeText={setEditName}
                placeholder="Your full name"
              />

              <Text style={styles.inputLabel}>Email Address *</Text>
              <TextInput
                style={styles.input}
                value={editEmail}
                onChangeText={setEditEmail}
                placeholder="your.email@nerditia.com"
                keyboardType="email-address"
                autoCapitalize="none"
              />

              <Text style={styles.inputLabel}>Phone Number</Text>
              <TextInput
                style={styles.input}
                value={editPhone}
                onChangeText={setEditPhone}
                placeholder="e.g. 9876543210"
                keyboardType="phone-pad"
              />

              <View style={styles.readOnlyNote}>
                <Ionicons name="information-circle-outline" size={16} color="#4F46E5" />
                <Text style={styles.readOnlyNoteText}>
                  Employee ID, Role, and Designation can only be modified by HR / Admin.
                </Text>
              </View>

              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={handleSaveProfile}
                disabled={savingProfile}
              >
                {savingProfile ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.primaryBtnText}>Save Changes</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelModalBtn}
                onPress={() => setShowEditModal(false)}
                disabled={savingProfile}
              >
                <Text style={styles.cancelModalText}>Cancel</Text>
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardModalOverlay>
      </Modal>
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
  editHeaderBtn: {
    padding: 6,
  },
  topTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#0F172A',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  profileCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    alignItems: 'center',
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  avatarWrap: {
    position: 'relative',
    marginBottom: 12,
  },
  avatarLarge: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#EEF2FF',
    borderWidth: 2,
    borderColor: '#4F46E5',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLargeImg: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: '#C7D2FE',
    backgroundColor: '#EEF2FF',
  },
  avatarCamBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#4F46E5',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  avatarLargeText: {
    color: '#4F46E5',
    fontSize: 26,
    fontWeight: '900',
  },
  profileName: {
    fontSize: 18,
    fontWeight: '800',
    color: '#0F172A',
  },
  profileRole: {
    fontSize: 13,
    color: '#64748B',
    marginTop: 2,
  },
  roleBadge: {
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 8,
    marginTop: 8,
    marginBottom: 10,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#4338CA',
  },
  editProfilePillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#EEF2FF',
    borderWidth: 1,
    borderColor: '#C7D2FE',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 20,
    marginBottom: 14,
  },
  editProfilePillText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#4F46E5',
  },
  detailsGrid: {
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 12,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F8FAFC',
  },
  detailLabel: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '600',
  },
  detailVal: {
    fontSize: 13,
    color: '#1E293B',
    fontWeight: '700',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  cardHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#0F172A',
  },
  cardHeaderSubtitle: {
    fontSize: 12,
    color: '#64748B',
    marginTop: 2,
    marginBottom: 12,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#334155',
    marginBottom: 6,
    marginTop: 6,
  },
  input: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 10,
    padding: 12,
    fontSize: 14,
    color: '#0F172A',
    marginBottom: 10,
  },
  primaryBtn: {
    backgroundColor: '#4F46E5',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  logoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    paddingVertical: 14,
    borderRadius: 14,
    marginTop: 8,
  },
  logoutBtnText: {
    color: '#EF4444',
    fontSize: 15,
    fontWeight: '700',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.5)',
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 20,
    maxHeight: '80%',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 10,
    elevation: 5,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
  },
  readOnlyNote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#EEF2FF',
    padding: 10,
    borderRadius: 8,
    marginVertical: 10,
  },
  readOnlyNoteText: {
    fontSize: 11,
    color: '#4F46E5',
    flex: 1,
    fontWeight: '500',
  },
  cancelModalBtn: {
    alignItems: 'center',
    paddingVertical: 12,
    marginTop: 6,
  },
  cancelModalText: {
    fontSize: 14,
    color: '#64748B',
    fontWeight: '600',
  },
})
