import React, { createContext, useCallback, useContext, useRef, useState } from 'react'
import {
  Animated,
  Easing,
  Modal,
  Platform,
  StatusBar,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'

const ToastContext = createContext({
  show: () => {},
  success: () => {},
  error: () => {},
  warning: () => {},
  info: () => {},
  confirm: async () => false,
})

const TOAST_VARIANTS = {
  success: {
    bg: '#FFFFFF',
    border: '#A7F3D0',
    accent: '#10B981',
    iconBg: '#ECFDF5',
    icon: 'checkmark-circle',
    defaultTitle: 'Success',
  },
  error: {
    bg: '#FFFFFF',
    border: '#FECACA',
    accent: '#EF4444',
    iconBg: '#FEF2F2',
    icon: 'close-circle',
    defaultTitle: 'Error',
  },
  warning: {
    bg: '#FFFFFF',
    border: '#FDE68A',
    accent: '#F59E0B',
    iconBg: '#FFFBEB',
    icon: 'warning',
    defaultTitle: 'Attention',
  },
  info: {
    bg: '#FFFFFF',
    border: '#C7D2FE',
    accent: '#4F46E5',
    iconBg: '#EEF2FF',
    icon: 'information-circle',
    defaultTitle: 'Notice',
  },
}

export function ToastProvider({ children }) {
  const [toast, setToast] = useState(null)
  const [dialog, setDialog] = useState(null)
  const anim = useRef(new Animated.Value(0)).current
  const dialogAnim = useRef(new Animated.Value(0)).current
  const timerRef = useRef(null)
  const confirmResolveRef = useRef(null)

  const hide = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
    Animated.timing(anim, {
      toValue: 0,
      duration: 200,
      easing: Easing.in(Easing.ease),
      useNativeDriver: true,
    }).start(() => setToast(null))
  }, [anim])

  const show = useCallback(
    ({ type = 'info', title, message, duration = 3200 }) => {
      if (!message && !title) return
      if (timerRef.current) clearTimeout(timerRef.current)
      setToast({ type, title, message })
      anim.setValue(0)
      Animated.spring(anim, {
        toValue: 1,
        tension: 90,
        friction: 11,
        useNativeDriver: true,
      }).start()
      timerRef.current = setTimeout(hide, duration)
    },
    [anim, hide]
  )

  const closeDialog = useCallback(
    (result) => {
      Animated.timing(dialogAnim, {
        toValue: 0,
        duration: 150,
        useNativeDriver: true,
      }).start(() => {
        setDialog(null)
        if (confirmResolveRef.current) {
          confirmResolveRef.current(result)
          confirmResolveRef.current = null
        }
      })
    },
    [dialogAnim]
  )

  const confirm = useCallback(
    ({
      title = 'Confirm Action',
      message = '',
      confirmText = 'Confirm',
      cancelText = 'Cancel',
      tone = 'primary',
      onConfirm,
    }) =>
      new Promise((resolve) => {
        confirmResolveRef.current = async (ok) => {
          if (ok && onConfirm) {
            try {
              await onConfirm()
            } catch {}
          }
          resolve(ok)
        }
        setDialog({ title, message, confirmText, cancelText, tone })
        dialogAnim.setValue(0)
        Animated.spring(dialogAnim, {
          toValue: 1,
          tension: 110,
          friction: 11,
          useNativeDriver: true,
        }).start()
      }),
    [dialogAnim]
  )

  const api = {
    show,
    success: (message, title) => show({ type: 'success', title, message }),
    error: (message, title) => show({ type: 'error', title, message, duration: 4000 }),
    warning: (message, title) => show({ type: 'warning', title, message, duration: 3800 }),
    info: (message, title) => show({ type: 'info', title, message }),
    confirm,
  }

  const v = TOAST_VARIANTS[toast?.type] || TOAST_VARIANTS.info
  const topOffset = Platform.OS === 'ios' ? 54 : (StatusBar.currentHeight || 24) + 10

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.portal,
            {
              top: topOffset,
              opacity: anim,
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-24, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={hide}
            style={[styles.card, { backgroundColor: v.bg, borderColor: v.border }]}
          >
            <View style={[styles.accentBar, { backgroundColor: v.accent }]} />
            <View style={[styles.iconWrap, { backgroundColor: v.iconBg }]}>
              <Ionicons name={v.icon} size={20} color={v.accent} />
            </View>
            <View style={styles.textCol}>
              <Text style={styles.title} numberOfLines={1}>
                {toast.title || v.defaultTitle}
              </Text>
              {!!toast.message && (
                <Text style={styles.message} numberOfLines={3}>
                  {toast.message}
                </Text>
              )}
            </View>
            <Ionicons name="close" size={16} color="#94A3B8" style={{ marginLeft: 6 }} />
          </TouchableOpacity>
        </Animated.View>
      )}
      {dialog && (
        <Modal visible transparent animationType="none" onRequestClose={() => closeDialog(false)}>
          <View style={styles.dialogBackdrop}>
            <Animated.View
              style={[
                styles.dialogCard,
                {
                  opacity: dialogAnim,
                  transform: [
                    {
                      scale: dialogAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.92, 1],
                      }),
                    },
                  ],
                },
              ]}
            >
              {(() => {
                const toneMap = {
                  danger: { bg: '#FEF2F2', color: '#DC2626', icon: 'alert-circle' },
                  warning: { bg: '#FFFBEB', color: '#D97706', icon: 'warning' },
                  success: { bg: '#ECFDF5', color: '#059669', icon: 'checkmark-circle' },
                  primary: { bg: '#EEF2FF', color: '#4F46E5', icon: 'help-circle' },
                }
                const t = toneMap[dialog.tone] || toneMap.primary
                return (
                  <>
                    <View style={[styles.dialogIconWrap, { backgroundColor: t.bg }]}>
                      <Ionicons name={t.icon} size={28} color={t.color} />
                    </View>
                    <Text style={styles.dialogTitle}>{dialog.title}</Text>
                    {!!dialog.message && <Text style={styles.dialogMessage}>{dialog.message}</Text>}
                    <View style={styles.dialogBtnRow}>
                      <TouchableOpacity
                        style={styles.dialogCancelBtn}
                        onPress={() => closeDialog(false)}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.dialogCancelText}>{dialog.cancelText}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.dialogConfirmBtn, { backgroundColor: t.color }]}
                        onPress={() => closeDialog(true)}
                        activeOpacity={0.85}
                      >
                        <Text style={styles.dialogConfirmText}>{dialog.confirmText}</Text>
                      </TouchableOpacity>
                    </View>
                  </>
                )
              })()}
            </Animated.View>
          </View>
        </Modal>
      )}
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
}

export function useConfirm() {
  return useContext(ToastContext).confirm
}

const styles = StyleSheet.create({
  portal: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 9999,
    elevation: 20,
  },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingVertical: 11,
    paddingRight: 12,
    paddingLeft: 0,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
    elevation: 8,
    overflow: 'hidden',
  },
  accentBar: {
    width: 4,
    alignSelf: 'stretch',
    marginRight: 10,
  },
  iconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  textCol: {
    flex: 1,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
    color: '#0F172A',
  },
  message: {
    fontSize: 12.5,
    color: '#475569',
    marginTop: 1,
    lineHeight: 17,
  },
  dialogBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 22,
    padding: 22,
    alignItems: 'center',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.2,
    shadowRadius: 24,
    elevation: 14,
  },
  dialogIconWrap: {
    width: 54,
    height: 54,
    borderRadius: 27,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  dialogTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
  },
  dialogMessage: {
    fontSize: 13.5,
    color: '#475569',
    textAlign: 'center',
    lineHeight: 20,
    marginTop: 8,
  },
  dialogBtnRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 20,
    width: '100%',
  },
  dialogCancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#F1F5F9',
    alignItems: 'center',
  },
  dialogCancelText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#475569',
  },
  dialogConfirmBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
  },
  dialogConfirmText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
})
