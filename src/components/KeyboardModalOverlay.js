import React from 'react'
import { KeyboardAvoidingView, Platform, View } from 'react-native'

/**
 * Wraps Modal overlays so inputs inside centered or bottom-sheet modals
 * automatically shift above the mobile keyboard on both Android and iOS.
 */
export function KeyboardModalOverlay({ style, children, keyboardVerticalOffset = 0 }) {
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      <View style={style}>{children}</View>
    </KeyboardAvoidingView>
  )
}

/**
 * Wraps full-screen views containing TextInputs so content resizes above the keyboard.
 */
export function KeyboardScreenWrapper({ style, children, keyboardVerticalOffset = 0 }) {
  return (
    <KeyboardAvoidingView
      style={[{ flex: 1 }, style]}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={keyboardVerticalOffset}
    >
      {children}
    </KeyboardAvoidingView>
  )
}
