import React, { useEffect, useState, useCallback } from 'react';
import {
  Image,
  StyleSheet,
  ScrollView,
  View,
  Text,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  Alert,
  Platform,
} from 'react-native';
import { getDatabase, ref, onValue, off } from 'firebase/database';
import ParallaxScrollView from '@/components/ParallaxScrollView';
import { Tabs } from 'expo-router';
import { Ionicons, FontAwesome } from '@expo/vector-icons';

if (Platform.OS === 'web') {
  try {
    require('react-native-vector-icons/FontAwesome').loadFont();
    require('react-native-vector-icons/Ionicons').loadFont();
    // Add more icon sets if you use them
  } catch {}
}

const GREEN = '#34A853';
const LIGHT_GREEN = '#E8F5E9';

const FILTERS = [
  { label: 'All', value: 'all' },
  { label: 'Nature', value: 'nature' },
  { label: 'Cultural/Religion', value: 'Cultural/Religion' },
  { label: 'Shopping', value: 'shopping' },
  { label: 'Historical', value: 'historical' },
];

export default function HomeScreen() {
  const [attractions, setAttractions] = useState([]);
  const [events, setEvents] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [search, setSearch] = useState('');
  const [bookmarks, setBookmarks] = useState<string[]>([]);
  const [filter, setFilter] = useState('all');

  // Pull-to-refresh handler
  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchData();
    setTimeout(() => setRefreshing(false), 800);
  }, []);

  // Fetch data with cleanup
  const fetchData = () => {
    const db = getDatabase();
    const attractionsRef = ref(db, 'attractions');
    const eventsRef = ref(db, 'events');

    const handleAttractions = snapshot => {
      if (snapshot.exists()) setAttractions(Object.values(snapshot.val()));
      else setAttractions([]);
    };
    const handleEvents = snapshot => {
      if (snapshot.exists()) setEvents(Object.values(snapshot.val()));
      else setEvents([]);
    };

    onValue(attractionsRef, handleAttractions);
    onValue(eventsRef, handleEvents);

    // Cleanup listeners on unmount
    return () => {
      off(attractionsRef, 'value', handleAttractions);
      off(eventsRef, 'value', handleEvents);
    };
  };

  useEffect(() => {
    const cleanup = fetchData();
    return cleanup;
  }, []);

  // Bookmark toggle
  const toggleBookmark = (id: string) => {
    setBookmarks(prev =>
      prev.includes(id) ? prev.filter(b => b !== id) : [...prev, id]
    );
  };

  // Filter attractions
  const filteredAttractions = attractions.filter(a => {
    const matchesSearch =
      a.attractionName?.toLowerCase().includes(search.toLowerCase());
    let matchesFilter = false;
    if (filter === 'all') {
      matchesFilter = true;
    } else if (filter === 'cultural/religion') {
      matchesFilter =
        a.category &&
        (a.category.toLowerCase() === 'cultural' ||
          a.category.toLowerCase() === 'religion');
    } else {
      matchesFilter =
        a.category && a.category.toLowerCase() === filter;
    }
    return matchesSearch && matchesFilter;
  });

  return (
    <ParallaxScrollView
      headerBackgroundColor={{ light: GREEN, dark: '#1B5E20' }}
      headerImage={
        <Image
          source={require('@/assets/images/banner3.png')}
          style={styles.headerImage}
        />
      }
    >
      <View style={styles.section}>
        <Text style={styles.title}>
          Welcome to <Text style={{ color: GREEN }}>MATE!</Text>
        </Text>
        <Text style={styles.subtitle}>
          Your trusted guide for exploring Terengganu’s attractions, activities, and local tips.
        </Text>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={20} color={GREEN} style={{ marginRight: 8 }} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search attractions..."
          value={search}
          onChangeText={setSearch}
          placeholderTextColor="#A5D6A7"
        />
      </View>

      {/* Quick Filters */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.filterScroll}>
        {FILTERS.map(f => (
          <TouchableOpacity
            key={f.value}
            style={[
              styles.filterButton,
              filter === f.value && { backgroundColor: GREEN },
            ]}
            onPress={() => setFilter(f.value)}
          >
            <Text style={[
              styles.filterText,
              filter === f.value && { color: '#fff', fontWeight: 'bold' },
            ]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Explore Terengganu</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.horizontalScroll}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
          }
        >
          {filteredAttractions.map((attraction, index) => (
            <View key={index} style={styles.categoryCard}>
              <Image
                source={{ uri: attraction.image }}
                style={styles.cardImage}
              />
              <Text style={styles.cardText}>{attraction.attractionName}</Text>
              <TouchableOpacity
                style={styles.bookmarkBtn}
                onPress={() => toggleBookmark(attraction.attractionId?.toString())}
              >
                <FontAwesome
                  name={bookmarks.includes(attraction.attractionId?.toString()) ? 'bookmark' : 'bookmark-o'}
                  size={20}
                  color={GREEN}
                />
              </TouchableOpacity>
            </View>
          ))}
        </ScrollView>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Upcoming Events</Text>
        {events.filter(e => e.event_name && e.event_date).map((event, index) => (
          <View key={index} style={styles.eventCard}>
            <Text style={styles.eventTitle}>{event.event_name}</Text>
            <Text style={styles.eventDate}>📅 {event.event_date}</Text>
            <Text style={styles.eventDesc}>{event.event_loc}</Text>
          </View>
        ))}
      </View>

      <View style={styles.footer}>
        <Text style={styles.footerText}>
          Powered by <Text style={{ color: GREEN, fontWeight: 'bold' }}>MATE</Text> © 2024
        </Text>
      </View>

      <Tabs />
    </ParallaxScrollView>
  );
}

const styles = StyleSheet.create({
  headerImage: {
    height: 280,
    width: '100%',
    resizeMode: 'cover',
  },
  section: {
    padding: 20,
    backgroundColor: '#fff',
    borderRadius: 18,
    marginHorizontal: 16,
    marginTop: 16,
    shadowColor: GREEN,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 3,
  },
  title: {
    fontSize: 30,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 10,
    letterSpacing: 1,
  },
  subtitle: {
    fontSize: 16,
    textAlign: 'center',
    color: '#388E3C',
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: GREEN,
    marginBottom: 16,
    letterSpacing: 0.5,
  },
  horizontalScroll: {
    flexDirection: 'row',
  },
  categoryCard: {
    marginRight: 16,
    width: 130,
    alignItems: 'center',
    backgroundColor: LIGHT_GREEN,
    borderRadius: 16,
    padding: 10,
    shadowColor: GREEN,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.10,
    shadowRadius: 6,
    elevation: 2,
  },
  cardImage: {
    height: 80,
    width: 120,
    borderRadius: 10,
    marginBottom: 8,
  },
  cardText: {
    fontSize: 15,
    textAlign: 'center',
    color: GREEN,
    fontWeight: '600',
  },
  eventCard: {
    backgroundColor: LIGHT_GREEN,
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    shadowColor: GREEN,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.10,
    shadowRadius: 4,
    elevation: 2,
  },
  eventTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginBottom: 4,
    color: '#222',
  },
  eventDate: {
    fontSize: 14,
    color: '#555',
    marginBottom: 4,
  },
  eventDesc: {
    fontSize: 14,
    color: '#333',
  },
  footer: {
    padding: 18,
    alignItems: 'center',
    backgroundColor: GREEN,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    marginTop: 30,
  },
  footerText: {
    fontSize: 15,
    color: '#fff',
    fontWeight: '500',
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderColor: '#A5D6A7',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 4,
  },
  searchInput: {
    flex: 1,
    padding: 10,
    fontSize: 16,
    backgroundColor: 'transparent',
  },
  filterScroll: {
    flexDirection: 'row',
    marginHorizontal: 20,
    marginBottom: 8,
    marginTop: 2,
  },
  filterButton: {
    backgroundColor: LIGHT_GREEN,
    borderRadius: 16,
    paddingVertical: 6,
    paddingHorizontal: 16,
    marginRight: 10,
    borderWidth: 1,
    borderColor: GREEN,
  },
  filterText: {
    color: GREEN,
    fontSize: 14,
  },
  bookmarkBtn: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 4,
    elevation: 2,
  },
});
