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

const TOAST_ICONS = {
  success: { icon: 'checkmark-circle', color: '#34D399' },
  error: { icon: 'alert-circle', color: '#F87171' },
  warning: { icon: 'warning', color: '#FBBF24' },
  info: { icon: 'information-circle', color: '#93C5FD' },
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
    ({ type = 'info', title, message, duration = 2400 }) => {
      if (!message && !title) return
      if (timerRef.current) clearTimeout(timerRef.current)
      setToast({ type, title, message })
      anim.setValue(0)
      Animated.timing(anim, {
        toValue: 1,
        duration: 190,
        easing: Easing.out(Easing.cubic),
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
    success: (message, title) => show({ type: 'success', title, message, duration: 2400 }),
    error: (message, title) => show({ type: 'error', title, message, duration: 3200 }),
    warning: (message, title) => show({ type: 'warning', title, message, duration: 2800 }),
    info: (message, title) => show({ type: 'info', title, message, duration: 2200 }),
    confirm,
  }

  const iconMeta = TOAST_ICONS[toast?.type] || TOAST_ICONS.info
  const bottomOffset = Platform.OS === 'ios' ? 36 : 24

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.portal,
            {
              bottom: bottomOffset,
              opacity: anim,
              transform: [
                {
                  translateY: anim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [18, 0],
                  }),
                },
              ],
            },
          ]}
        >
          <TouchableOpacity
            activeOpacity={0.92}
            onPress={hide}
            style={styles.snackbar}
          >
            <Ionicons name={iconMeta.icon} size={18} color={iconMeta.color} />
            <Text style={styles.snackbarText} numberOfLines={2}>
              {toast.message || toast.title}
            </Text>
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
    left: 16,
    right: 16,
    alignItems: 'center',
    zIndex: 9999,
    elevation: 20,
  },
  snackbar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#0F172A',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    maxWidth: 420,
    width: '100%',
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.22,
    shadowRadius: 14,
    elevation: 10,
  },
  snackbarText: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '600',
    color: '#F8FAFC',
    lineHeight: 18,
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
