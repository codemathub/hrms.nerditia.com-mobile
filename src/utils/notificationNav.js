/**
 * Resolve exact Mobile screen + deep-link params for any notification item.
 */
export function getMobileNotificationTarget(
  notif,
  { isAdmin = false, isHR = false, hrPermissions = null } = {}
) {
  const t = String(notif?.type || '').toLowerCase()
  const refId = notif?.reference_id ?? null
  const hrAllowed = (key) => isAdmin || (isHR && hrPermissions?.[key] !== false)

  if (t.startsWith('missed_punch')) {
    return {
      screen: 'MissedPunch',
      params: {
        logId: refId,
        type: t,
        preferQueue: isAdmin || (hrAllowed('manage_missed_punch') && t === 'missed_punch_request'),
      },
    }
  }

  if (t.startsWith('leave')) {
    return {
      screen: 'Leave',
      params: {
        referenceId: refId,
        type: t,
      },
    }
  }

  if (t.startsWith('task')) {
    return {
      screen: 'Tasks',
      params: {
        referenceId: refId,
        type: t,
      },
    }
  }

  if (t.startsWith('petty_cash') || t.startsWith('expense')) {
    return {
      screen: 'Expenses',
      params: { referenceId: refId, type: t },
    }
  }

  if (t.startsWith('eod')) {
    return {
      screen: 'EOD',
      params: { type: t },
    }
  }

  if (t.startsWith('holiday')) {
    return {
      screen: 'Holidays',
      params: { type: t },
    }
  }

  if (t === 'checkout_reminder' || t === 'home') {
    return {
      screen: 'Home',
      params: { type: t },
    }
  }

  if (t.startsWith('break')) {
    if (t === 'break_warning' || t === 'break_ended' || t === 'break_auto_closed') {
      return {
        screen: 'Home',
        params: { type: t },
      }
    }
    return {
      screen: hrAllowed('view_break_queue') ? 'BreakQueue' : 'Home',
      params: { type: t },
    }
  }

  if (t.startsWith('attendance')) {
    return {
      screen: hrAllowed('view_other_attendance') ? 'AdminAttendance' : 'Attendance',
      params: { type: t },
    }
  }

  return { screen: 'Notifications', params: null }
}
