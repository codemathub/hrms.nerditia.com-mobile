import React, { useState } from 'react'
import {
  Modal,
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  ScrollView,
  Linking,
} from 'react-native'
import { Ionicons } from '@expo/vector-icons'

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window')

export function isImageFile(url = '') {
  if (!url || typeof url !== 'string') return false
  return /\.(jpg|jpeg|png|webp|gif|bmp|heic|heif)(\?.*)?$/i.test(url.trim())
}

export function resolveUploadUrl(path, apiBaseUrl = '') {
  if (!path) return ''
  const trimmed = String(path).trim()
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.startsWith('file://')) {
    return trimmed
  }
  const root = String(apiBaseUrl || '').replace(/\/api\/?$/, '')
  if (trimmed.startsWith('/uploads/')) return `${root}${trimmed}`
  if (trimmed.startsWith('uploads/')) return `${root}/${trimmed}`
  return `${root}/uploads/${trimmed}`
}

export function openAttachment(rawUrl, apiBaseUrl, setPreviewImageUrl) {
  const fullUrl = resolveUploadUrl(rawUrl, apiBaseUrl)
  if (!fullUrl) return
  if (isImageFile(fullUrl)) {
    setPreviewImageUrl(fullUrl)
  } else {
    Linking.openURL(fullUrl)
  }
}

export default function ImagePreviewModal({ imageUrl, title = 'Image Preview', onClose }) {
  const [loading, setLoading] = useState(true)
  const [hasError, setHasError] = useState(false)

  return (
    <Modal
      visible={Boolean(imageUrl)}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.topBar}>
          <Text style={styles.title} numberOfLines={1}>
            {title}
          </Text>
          <TouchableOpacity style={styles.closeBtn} onPress={onClose} activeOpacity={0.8}>
            <Ionicons name="close" size={22} color="#FFFFFF" />
            <Text style={styles.closeText}>Close</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          style={styles.scrollArea}
          contentContainerStyle={styles.scrollContent}
          maximumZoomScale={4}
          minimumZoomScale={1}
          centerContent
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        >
          {loading && !hasError && (
            <ActivityIndicator size="large" color="#FFFFFF" style={styles.loader} />
          )}

          {hasError ? (
            <View style={styles.errorBox}>
              <Ionicons name="image-outline" size={48} color="#94A3B8" />
              <Text style={styles.errorText}>Could not load image preview.</Text>
            </View>
          ) : imageUrl ? (
            <Image
              source={{ uri: imageUrl }}
              style={styles.fullImage}
              resizeMode="contain"
              onLoadStart={() => {
                setLoading(true)
                setHasError(false)
              }}
              onLoadEnd={() => setLoading(false)}
              onError={() => {
                setLoading(false)
                setHasError(true)
              }}
            />
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  )
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.96)',
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 48,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.12)',
  },
  title: {
    flex: 1,
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    marginRight: 12,
  },
  closeBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 10,
  },
  closeText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  scrollArea: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 12,
  },
  fullImage: {
    width: SCREEN_WIDTH - 24,
    height: SCREEN_HEIGHT - 160,
  },
  loader: {
    position: 'absolute',
    zIndex: 2,
  },
  errorBox: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  errorText: {
    color: '#CBD5E1',
    fontSize: 14,
    fontWeight: '600',
    marginTop: 10,
  },
})
