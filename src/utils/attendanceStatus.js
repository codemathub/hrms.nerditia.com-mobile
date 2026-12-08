/**
 * Shared Attendance / Leave / Week Off / Holiday display helper matching Web LeaveAttendanceCell.jsx 1:1.
 */
export function getDayStatusDisplay(day, isTeam = false) {
  if (isTeam) {
    const isPresent = Boolean(day?.in_time)
    const isOut = Boolean(day?.out_time)
    const onBreak = Boolean(day?.on_break_now || (day?.break_started_at && !day?.break_ended_at))
    const dur = (day?.leave_duration || 'full').toLowerCase()
    const hasApprovedLeave =
      Boolean(day?.is_paid_leave) ||
      day?.leave_status === 'approved' ||
      day?.leave_type === 'paid' ||
      day?.leave_type === 'unpaid'

    if (day?.is_absent || (day?.leave_status === 'rejected' && !isPresent)) {
      return {
        label: 'Absent',
        bg: '#FEF2F2',
        color: '#DC2626',
        border: '#FECACA',
        payLabel: 'Unpaid',
        payBg: '#FEF2F2',
        payColor: '#DC2626',
        reason: day?.leave_status === 'rejected' ? 'Not Approved' : null,
      }
    }
    if (hasApprovedLeave && dur === 'half') {
      return {
        label: 'Half Leave',
        bg: '#EFF6FF',
        color: '#2563EB',
        border: '#BFDBFE',
        payLabel: day?.is_paid_leave ? 'Paid' : 'Unpaid',
        payBg: day?.is_paid_leave ? '#ECFDF5' : '#F1F5F9',
        payColor: day?.is_paid_leave ? '#059669' : '#475569',
        reason: day?.half_slot === 'second_half' ? '2nd Half' : '1st Half',
      }
    }
    if (hasApprovedLeave && dur === 'short') {
      const timing =
        day?.short_start_time && day?.short_end_time
          ? `${day.short_start_time}–${day.short_end_time}`
          : `${day?.short_leave_hours || 0}h`
      return {
        label: 'Short Leave',
        bg: '#EFF6FF',
        color: '#2563EB',
        border: '#BFDBFE',
        payLabel: day?.is_paid_leave ? 'Paid' : 'Unpaid',
        payBg: day?.is_paid_leave ? '#ECFDF5' : '#F1F5F9',
        payColor: day?.is_paid_leave ? '#059669' : '#475569',
        reason: timing,
      }
    }
    if (hasApprovedLeave) {
      return {
        label: 'Leave',
        bg: '#EFF6FF',
        color: '#2563EB',
        border: '#BFDBFE',
        payLabel: day?.is_paid_leave ? 'Paid' : 'Unpaid',
        payBg: day?.is_paid_leave ? '#ECFDF5' : '#F1F5F9',
        payColor: day?.is_paid_leave ? '#059669' : '#475569',
        reason: null,
      }
    }
    if (onBreak) {
      return { label: 'On Break', bg: '#FFFBEB', color: '#D97706', border: '#FDE68A', payLabel: null, reason: null }
    }
    if (isOut) {
      return { label: 'Punched Out', bg: '#EFF6FF', color: '#2563EB', border: '#BFDBFE', payLabel: 'Paid', payBg: '#ECFDF5', payColor: '#059669', reason: null }
    }
    if (isPresent) {
      return { label: 'Working', bg: '#ECFDF5', color: '#059669', border: '#A7F3D0', payLabel: 'Paid', payBg: '#ECFDF5', payColor: '#059669', reason: null }
    }
    return { label: 'Not Marked', bg: '#F1F5F9', color: '#64748B', border: '#E2E8F0', payLabel: null, reason: null }
  }

  const code = day?.status_code
  const label = day?.status_label
  const payStatus = day?.pay_status
  const payLabel = day?.pay_label && day.pay_label !== '-' ? day.pay_label : null
  const reason = day?.status_reason || null

  if (code && label) {
    let palette = { bg: '#F1F5F9', color: '#64748B', border: '#E2E8F0' }
    if (code === 'present') palette = { bg: '#ECFDF5', color: '#059669', border: '#A7F3D0' }
    else if (code === 'week_off') palette = { bg: '#EEF2FF', color: '#4338CA', border: '#C7D2FE' }
    else if (code === 'holiday') palette = { bg: '#FFFBEB', color: '#D97706', border: '#FDE68A' }
    else if (code === 'leave' || code === 'half_leave' || code === 'short_leave') {
      palette = { bg: '#EFF6FF', color: '#2563EB', border: '#BFDBFE' }
    } else if (code === 'absent') {
      palette = { bg: '#FEF2F2', color: '#DC2626', border: '#FECACA' }
    }

    const payBg =
      payStatus === 'paid' ? '#ECFDF5' : code === 'absent' ? '#FEF2F2' : '#F1F5F9'
    const payColor =
      payStatus === 'paid' ? '#059669' : code === 'absent' ? '#DC2626' : '#475569'

    return {
      ...palette,
      label,
      payLabel,
      payBg,
      payColor,
      reason,
    }
  }

  return {
    label: day?.is_holiday ? 'Holiday' : day?.in_time ? 'Present' : '-',
    bg: day?.in_time ? '#ECFDF5' : '#F1F5F9',
    color: day?.in_time ? '#059669' : '#64748B',
    border: day?.in_time ? '#A7F3D0' : '#E2E8F0',
    payLabel: day?.in_time || day?.is_holiday ? 'Paid' : null,
    payBg: '#ECFDF5',
    payColor: '#059669',
    reason: null,
  }
}
