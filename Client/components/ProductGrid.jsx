import React from 'react';
import { View, Text, Image, StyleSheet, ScrollView, TouchableOpacity, TextInput } from 'react-native';

// Simple presentational grid - import and style to match your app theme
export default function ProductGrid({ products = [], onPressProduct = () => {} }) {
  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.title}>Products</Text>

      <View style={styles.filters}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{marginBottom:8}}>
          <TouchableOpacity style={[styles.chip, styles.chipActive]}><Text style={styles.chipTextActive}>All</Text></TouchableOpacity>
          <TouchableOpacity style={styles.chip}><Text style={styles.chipText}>Hardware</Text></TouchableOpacity>
          <TouchableOpacity style={styles.chip}><Text style={styles.chipText}>Peripherals</Text></TouchableOpacity>
        </ScrollView>
      </View>

      <View style={styles.grid}>
        {products.map((p) => (
          <TouchableOpacity key={p.id} style={styles.card} onPress={() => onPressProduct(p)}>
            <Image source={p.image || require('../assets/product-1.jpg')} style={styles.thumb} />
            <View style={styles.meta}>
              <Text style={styles.name}>{p.name}</Text>
              <Text style={styles.sku}>{p.sku || p.productId}</Text>
              <Text style={styles.price}>{p.price ? `$${p.price}` : ''}</Text>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16 },
  title: { fontSize: 20, marginBottom: 8 },
  filters: { marginBottom: 12 },
  chip: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 999, backgroundColor: '#f3f4f6', marginRight: 8 },
  chipText: { color: '#0b1320' },
  chipActive: { backgroundColor: '#14b8a6' },
  chipTextActive: { color: '#fff' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  card: { width: '48%', backgroundColor: '#fff', borderRadius: 12, padding: 10, marginBottom: 12, flexDirection: 'row' },
  thumb: { width: 72, height: 72, borderRadius: 8, marginRight: 8 },
  meta: { flex: 1 },
  name: { fontSize: 14, fontWeight: '600' },
  sku: { fontSize: 12, color: '#6b7280', marginTop: 4 },
  price: { fontWeight: '700', marginTop: 6 }
});
