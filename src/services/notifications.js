import * as Notifications from 'expo-notifications'
import * as Device from 'expo-device'
import Constants from 'expo-constants'
import { Platform } from 'react-native'
import api from '../api/client'

// Configure foreground & background notification presentation
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
})

export const BREAK_CATEGORY_ID = 'BREAK_ALERT_ACTIONS'
export const END_BREAK_ACTION_ID = 'END_BREAK'
export const BREAK_BUZZER_CHANNEL_ID = 'nerditia-break-buzzer'

export async function configureNotificationChannelsAndCategories() {
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('nerditia-alerts', {
      name: 'Nerditia HRMS Alerts',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#4F46E5',
      sound: 'default',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
    })
    await Notifications.setNotificationChannelAsync(BREAK_BUZZER_CHANNEL_ID, {
      name: 'Break End Buzzer & Overlay',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 500, 200, 500, 200, 600],
      lightColor: '#DC2626',
      sound: 'buzzer.wav',
      lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      bypassDnd: true,
    })
  }

  try {
    await Notifications.setNotificationCategoryAsync(BREAK_CATEGORY_ID, [
      {
        identifier: END_BREAK_ACTION_ID,
        buttonTitle: 'End Break Now',
        options: {
          opensAppToForeground: false,
          isDestructive: true,
        },
      },
    ])
  } catch {
    // Ignore on platforms that do not support categories
  }
}

export async function registerForPushNotificationsAsync() {
  let token = null

  await configureNotificationChannelsAndCategories()

  if (Device.isDevice) {
    const { status: existingStatus } = await Notifications.getPermissionsAsync()
    let finalStatus = existingStatus
    if (existingStatus !== 'granted') {
      const { status } = await Notifications.requestPermissionsAsync()
      finalStatus = status
    }
    if (finalStatus !== 'granted') {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.log('Permission not granted for push notifications')
      }
      return null
    }

    try {
      const projectId =
        Constants?.expoConfig?.extra?.eas?.projectId ||
        Constants?.easConfig?.projectId ||
        undefined
      const pushTokenData = projectId
        ? await Notifications.getExpoPushTokenAsync({ projectId })
        : await Notifications.getExpoPushTokenAsync()
      token = pushTokenData.data

      await api.post('/notifications/register-device', {
        expo_push_token: token,
        platform: Platform.OS,
      })
    } catch (e) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.log('Error getting/registering push token:', e)
      }
    }
  } else if (typeof __DEV__ !== 'undefined' && __DEV__) {
    console.log('Must use physical device for real background push notifications')
  }

  return token
}

export function subscribeToNotificationEvents(onNotificationReceived, onNotificationResponse) {
  const receivedSub = Notifications.addNotificationReceivedListener((notification) => {
    if (onNotificationReceived) onNotificationReceived(notification)
  })

  const responseSub = Notifications.addNotificationResponseReceivedListener((response) => {
    if (onNotificationResponse) onNotificationResponse(response)
  })

  return () => {
    receivedSub.remove()
    responseSub.remove()
  }
}

let lastScheduledCheckoutKey = null

export async function cancelCheckoutReminderNotifications() {
  lastScheduledCheckoutKey = null
  try {
    const pending = await Notifications.getAllScheduledNotificationsAsync()
    for (const req of pending || []) {
      if (req?.content?.data?.type === 'checkout_reminder') {
        await Notifications.cancelScheduledNotificationAsync(req.identifier).catch(() => {})
      }
    }
  } catch {
    // Ignore on unsupported simulators/environments
  }
}

export async function syncCheckoutReminderNotification(expectedReminderIso, serverTimeIso, graceMinutes = 10) {
  if (!expectedReminderIso) {
    await cancelCheckoutReminderNotifications()
    return
  }

  const expectedMs = new Date(expectedReminderIso).getTime()
  const serverMs = serverTimeIso ? new Date(serverTimeIso).getTime() : Date.now()
  if (Number.isNaN(expectedMs) || Number.isNaN(serverMs)) return

  const deltaMs = expectedMs - serverMs
  const targetMs = Date.now() + deltaMs

  // Never trigger at Mark IN or if the time has already passed
  if (targetMs <= Date.now() + 2000) {
    await cancelCheckoutReminderNotifications()
    return
  }

  const safeGrace = Math.max(0, Number(graceMinutes ?? 10))
  const key = `${expectedReminderIso}|${safeGrace}`
  if (lastScheduledCheckoutKey === key) return

  await cancelCheckoutReminderNotifications()
  lastScheduledCheckoutKey = key
  const graceDesc = safeGrace > 0 ? `${safeGrace} minute(s) ago` : 'just now'
  const triggerSec = Math.max(2, Math.round((targetMs - Date.now()) / 1000))
  try {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: '⏰ Check-Out Reminder',
        body: `Your shift ended ${graceDesc} and you have not Marked OUT yet. Tap to Mark OUT now.`,
        sound: 'default',
        priority: Notifications.AndroidNotificationPriority.MAX,
        data: { type: 'checkout_reminder', screen: 'Home' },
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: triggerSec,
        repeats: false,
        channelId: 'nerditia-alerts',
      },
    })
  } catch {
    // Ignore on unsupported environments
  }
}
