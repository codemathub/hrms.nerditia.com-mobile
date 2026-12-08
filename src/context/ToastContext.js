import React, { createContext, useCallback, useContext, useRef, useState } from 'react'
import {
  Animated,
  Easing,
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
  const anim = useRef(new Animated.Value(0)).current
  const timerRef = useRef(null)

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

  const api = {
    show,
    success: (message, title) => show({ type: 'success', title, message }),
    error: (message, title) => show({ type: 'error', title, message, duration: 4000 }),
    warning: (message, title) => show({ type: 'warning', title, message, duration: 3800 }),
    info: (message, title) => show({ type: 'info', title, message }),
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
    </ToastContext.Provider>
  )
}

export function useToast() {
  return useContext(ToastContext)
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
})
