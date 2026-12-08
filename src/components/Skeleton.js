import React, { useEffect, useRef } from 'react'
import { Animated, Easing, StyleSheet, View } from 'react-native'

export function SkeletonBlock({ width = '100%', height = 14, borderRadius = 8, style }) {
  const pulse = useRef(new Animated.Value(0.45)).current

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    )
    loop.start()
    return () => loop.stop()
  }, [pulse])

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: '#E2E8F0',
          opacity: pulse,
        },
        style,
      ]}
    />
  )
}

export function HomeSkeleton() {
  return (
    <View style={styles.homeWrap}>
      {/* Top Header */}
      <View style={styles.topRow}>
        <SkeletonBlock width={130} height={28} borderRadius={8} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <SkeletonBlock width={36} height={36} borderRadius={18} />
          <SkeletonBlock width={36} height={36} borderRadius={18} />
        </View>
      </View>

      {/* Greeting */}
      <SkeletonBlock width={180} height={22} borderRadius={8} style={{ marginTop: 14 }} />
      <SkeletonBlock width={130} height={13} borderRadius={6} style={{ marginTop: 6 }} />

      {/* Attendance Hero Card */}
      <View style={styles.heroCard}>
        <View style={styles.rowBetween}>
          <SkeletonBlock width={110} height={14} />
          <SkeletonBlock width={76} height={24} borderRadius={12} />
        </View>
        <SkeletonBlock width={160} height={34} borderRadius={10} style={{ marginTop: 16 }} />
        <SkeletonBlock width="80%" height={12} style={{ marginTop: 10 }} />
        <View style={[styles.rowBetween, { marginTop: 18, gap: 12 }]}>
          <SkeletonBlock width="48%" height={44} borderRadius={12} />
          <SkeletonBlock width="48%" height={44} borderRadius={12} />
        </View>
      </View>

      {/* Quick Actions Grid */}
      <SkeletonBlock width={120} height={15} style={{ marginTop: 20, marginBottom: 12 }} />
      <View style={styles.grid}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <View key={i} style={styles.gridCard}>
            <SkeletonBlock width={38} height={38} borderRadius={12} />
            <SkeletonBlock width="70%" height={13} style={{ marginTop: 10 }} />
            <SkeletonBlock width="50%" height={10} style={{ marginTop: 6 }} />
          </View>
        ))}
      </View>
    </View>
  )
}

export function ListSkeleton({ count = 5 }) {
  return (
    <View style={styles.listWrap}>
      {Array.from({ length: count }).map((_, idx) => (
        <View key={idx} style={styles.listCard}>
          <View style={styles.rowBetween}>
            <SkeletonBlock width="55%" height={16} />
            <SkeletonBlock width={72} height={22} borderRadius={11} />
          </View>
          <SkeletonBlock width="85%" height={12} style={{ marginTop: 10 }} />
          <SkeletonBlock width="65%" height={12} style={{ marginTop: 6 }} />
          <View style={[styles.rowBetween, { marginTop: 12 }]}>
            <SkeletonBlock width={90} height={11} />
            <SkeletonBlock width={70} height={11} />
          </View>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  homeWrap: {
    flex: 1,
    backgroundColor: '#F5F7FA',
    paddingHorizontal: 16,
    paddingTop: 48,
  },
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  rowBetween: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  heroCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    padding: 18,
    marginTop: 18,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 10,
  },
  gridCard: {
    width: '48%',
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  listWrap: {
    padding: 16,
    gap: 12,
  },
  listCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
})
