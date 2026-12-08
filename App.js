import React, { useState } from 'react'
import { StatusBar } from 'expo-status-bar'
import { Animated, BackHandler, Easing, StyleSheet, View, Image, Text, TouchableOpacity } from 'react-native'
import { AuthProvider, useAuth } from './src/context/AuthContext'
import { SyncProvider, useAutoRefresh, useSync } from './src/context/SyncContext'
import { ToastProvider, useToast } from './src/context/ToastContext'

import LoginScreen from './src/screens/LoginScreen'
import HomeScreen from './src/screens/HomeScreen'
import AttendanceScreen from './src/screens/AttendanceScreen'
import LeaveScreen from './src/screens/LeaveScreen'
import TaskScreen from './src/screens/TaskScreen'
import HolidayScreen from './src/screens/HolidayScreen'
import EODScreen from './src/screens/EODScreen'
import ExpenseScreen from './src/screens/ExpenseScreen'
import UserManageScreen from './src/screens/UserManageScreen'
import AdminSettingsScreen from './src/screens/AdminSettingsScreen'
import AdminAttendanceScreen from './src/screens/AdminAttendanceScreen'
import HRPermissionsScreen from './src/screens/HRPermissionsScreen'
import AuditLogsScreen from './src/screens/AuditLogsScreen'
import PerformanceScreen from './src/screens/PerformanceScreen'
import SalaryReportScreen from './src/screens/SalaryReportScreen'
import BreakQueueScreen from './src/screens/BreakQueueScreen'
import NotificationScreen from './src/screens/NotificationScreen'
import ProfileScreen from './src/screens/ProfileScreen'
import MissedPunchScreen from './src/screens/MissedPunchScreen'
import MissedPunchWarningModal from './src/components/MissedPunchWarningModal'
import BreakAlertModal from './src/components/BreakAlertModal'
import OfflineBanner from './src/components/OfflineBanner'
import * as Notifications from 'expo-notifications'
import api from './src/api/client'
import {
  END_BREAK_ACTION_ID,
  registerForPushNotificationsAsync,
  subscribeToNotificationEvents,
} from './src/services/notifications'
import { getMobileNotificationTarget } from './src/utils/notificationNav'

function MainNavigator() {
  const { user, isAdmin, isHR, loading, refreshUser } = useAuth()
  const { checkNow } = useSync ? useSync() : { checkNow: () => { } }
  const toast = useToast()
  const [currentScreen, setCurrentScreen] = useState('Home')
  const [navParams, setNavParams] = useState(null)
  const historyRef = React.useRef([])
  const lastBackPressRef = React.useRef(0)

  useAutoRefresh(['settings', 'users'], refreshUser, Boolean(user?.user_id))

  // Reset to 'Home' screen only when logged-in user identity changes
  React.useEffect(() => {
    historyRef.current = []
    setCurrentScreen('Home')
    setNavParams(null)
  }, [user?.user_id])

  const navigateTo = React.useCallback(
    (screen, params = null) => {
      if (screen !== currentScreen) {
        historyRef.current.push({ screen: currentScreen, params: navParams })
      }
      setNavParams(params)
      setCurrentScreen(screen)
    },
    [currentScreen, navParams]
  )

  const navigateBack = React.useCallback(() => {
    const prev = historyRef.current.pop()
    if (prev) {
      setNavParams(prev.params ?? null)
      setCurrentScreen(prev.screen)
    } else {
      setNavParams(null)
      setCurrentScreen('Home')
    }
  }, [])

  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!user?.user_id) return false
      if (currentScreen !== 'Home') {
        navigateBack()
        return true
      }
      const now = Date.now()
      if (now - lastBackPressRef.current < 2000) {
        return false
      }
      lastBackPressRef.current = now
      toast.info('Press back again to exit', 'Nerditia HRMS')
      return true
    })
    return () => sub.remove()
  }, [user?.user_id, currentScreen, navigateBack, toast])

  const handleNotificationResponse = React.useCallback(
    async (response) => {
      if (!response || !user?.user_id) return
      const actionId = response.actionIdentifier
      const notifId = response.notification?.request?.identifier
      const data = response.notification?.request?.content?.data || {}

      if (actionId === END_BREAK_ACTION_ID) {
        try {
          await api.post('/attendance/break/end')
          const pending = await Notifications.getAllScheduledNotificationsAsync().catch(() => [])
          for (const req of pending || []) {
            const k = req?.content?.data?.type
            if (k === 'break_warning' || k === 'break_ended') {
              await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => { })
            }
          }
          if (notifId) {
            await Notifications.dismissNotificationAsync(notifId).catch(() => { })
          }
        } catch {
          // Fallback to Home screen if end-break request failed
        }
        navigateTo('Home', { type: 'break_ended' })
        return
      }

      if (data.notification_id) {
        api.post(`/notifications/${data.notification_id}/read`).catch(() => { })
      }

      if (data.type || data.screen) {
        const target = getMobileNotificationTarget(
          { type: data.type || data.screen, reference_id: data.reference_id ?? null },
          { isAdmin, isHR, hrPermissions: user?.hr_permissions }
        )
        if (target?.screen && target.screen !== 'Notifications') {
          navigateTo(target.screen, target.params)
          return
        }
        if (data.screen) {
          navigateTo(data.screen, data)
          return
        }
      }
      navigateTo('Notifications')
    },
    [user?.user_id, user?.hr_permissions, isAdmin, isHR, navigateTo]
  )

  React.useEffect(() => {
    if (!user?.user_id) return undefined
    registerForPushNotificationsAsync().catch(() => { })

    Notifications.getLastNotificationResponseAsync()
      .then((lastResp) => {
        if (lastResp) {
          handleNotificationResponse(lastResp)
        }
      })
      .catch(() => { })

    const unsubscribe = subscribeToNotificationEvents(null, (response) => {
      handleNotificationResponse(response)
    })
    return unsubscribe
  }, [user?.user_id, handleNotificationResponse])

  const homeAnim = React.useRef(new Animated.Value(0)).current

  React.useEffect(() => {
    if (!loading && user) {
      homeAnim.setValue(0)
      Animated.timing(homeAnim, {
        toValue: 1,
        duration: 420,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
        useNativeDriver: true,
      }).start()
    }
  }, [loading, user?.user_id, homeAnim])

  if (loading) {
    return (
      <View style={styles.splash}>
        <StatusBar style="dark" />
        <Image
          source={require('./assets/logo-dark.png')}
          style={{ width: 200, height: 56, resizeMode: 'contain' }}
        />
      </View>
    )
  }

  if (!user) {
    return (
      <View style={styles.appContainer}>
        <StatusBar style="dark" />
        <OfflineBanner onRetry={() => refreshUser()} />
        <LoginScreen />
      </View>
    )
  }

  return (
    <Animated.View
      style={[
        styles.appContainer,
        {
          opacity: homeAnim,
          transform: [
            {
              translateY: homeAnim.interpolate({
                inputRange: [0, 1],
                outputRange: [18, 0],
              }),
            },
          ],
        },
      ]}
    >
      <StatusBar style="dark" />
      <OfflineBanner onRetry={() => { refreshUser(); checkNow && checkNow() }} />
      {currentScreen === 'Home' && <HomeScreen onNavigate={navigateTo} />}
      {currentScreen === 'Attendance' && <AttendanceScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'Leave' && <LeaveScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'Tasks' && <TaskScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'Holidays' && <HolidayScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'EOD' && <EODScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'Expenses' && <ExpenseScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'Team' && <UserManageScreen onBack={navigateBack} />}
      {currentScreen === 'UserManage' && <UserManageScreen onBack={navigateBack} />}
      {currentScreen === 'AdminSettings' && <AdminSettingsScreen onBack={navigateBack} />}
      {currentScreen === 'HRPermissions' && <HRPermissionsScreen onBack={navigateBack} />}
      {currentScreen === 'AuditLogs' && <AuditLogsScreen onBack={navigateBack} />}
      {currentScreen === 'Performance' && <PerformanceScreen onBack={navigateBack} />}
      {currentScreen === 'AdminAttendance' && <AdminAttendanceScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'SalaryReport' && <SalaryReportScreen onBack={navigateBack} />}
      {currentScreen === 'BreakQueue' && <BreakQueueScreen onBack={navigateBack} />}
      {currentScreen === 'Notifications' && <NotificationScreen onBack={navigateBack} onNavigate={navigateTo} />}
      {currentScreen === 'MissedPunch' && <MissedPunchScreen onBack={navigateBack} initialParams={navParams} />}
      {currentScreen === 'Profile' && <ProfileScreen onBack={navigateBack} />}
      <MissedPunchWarningModal onNavigateMissedPunch={() => navigateTo('MissedPunch')} />
      <BreakAlertModal />
    </Animated.View>
  )
}

class AppErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(err) {
    console.warn('App render error:', err?.message || err)
  }

  render() {
    if (this.state.hasError) {
      return (
        <View style={styles.splash}>
          <Text style={{ fontSize: 16, fontWeight: '700', color: '#0F172A', marginBottom: 8 }}>
            Something went wrong
          </Text>
          <TouchableOpacity
            onPress={() => this.setState({ hasError: false })}
            style={{ backgroundColor: '#4F46E5', paddingHorizontal: 18, paddingVertical: 10, borderRadius: 8 }}
          >
            <Text style={{ color: '#FFFFFF', fontWeight: '600' }}>Reload Screen</Text>
          </TouchableOpacity>
        </View>
      )
    }
    return this.props.children
  }
}

export default function App() {
  return (
    <AppErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <SyncProvider>
            <MainNavigator />
          </SyncProvider>
        </AuthProvider>
      </ToastProvider>
    </AppErrorBoundary>
  )
}

const styles = StyleSheet.create({
  appContainer: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
  splash: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F5F7FA',
  },
  splashText: {
    marginTop: 14,
    fontSize: 14,
    color: '#64748B',
    fontWeight: '600',
  },
})
