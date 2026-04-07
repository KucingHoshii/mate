import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, Modal, Alert, ActivityIndicator
} from 'react-native';
import DateTimePickerModal from 'react-native-modal-datetime-picker';
import { app } from '../../config/firebaseConfig';
import { Ionicons } from '@expo/vector-icons';
import { getDatabase, ref as dbRef, get, push, onValue, remove, update } from 'firebase/database';
import { useAuth } from '../../context/AuthContext';
import * as Location from 'expo-location';
import * as Linking from 'expo-linking';

const db = getDatabase(app);

function getDistance(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function getSuggestedRoute(points) {
  if (points.length < 2) return points;
  const route = [];
  const visited = new Set();
  let current = points[0];
  route.push(current);
  visited.add(current.id ? current.id + (current.type || '') : current.event_id);
  while (route.length < points.length) {
    let nearest = null;
    let minDist = Infinity;
    for (const p of points) {
      const key = p.id ? p.id + (p.type || '') : p.event_id;
      if (visited.has(key)) continue;
      const dist = getDistance(current.latitude, current.longitude, p.latitude, p.longitude);
      if (dist < minDist) {
        minDist = dist;
        nearest = p;
      }
    }
    if (nearest) {
      route.push(nearest);
      visited.add(nearest.id ? nearest.id + (nearest.type || '') : nearest.event_id);
      current = nearest;
    } else {
      break;
    }
  }
  return route;
}

function getTotalDistance(route) {
  let total = 0;
  for (let i = 1; i < route.length; i++) {
    total += getDistance(
      route[i - 1].latitude,
      route[i - 1].longitude,
      route[i].latitude,
      route[i].longitude
    );
  }
  return total;
}

export default function PlanScreen() {
  const { user } = useAuth();
  const userId = user?.uid;

  const [trips, setTrips] = useState([]);
  const [showForm, setShowForm] = useState(false);

  // Form states
  const [tripName, setTripName] = useState('');
  const [attractions, setAttractions] = useState([]);
  const [businesses, setBusinesses] = useState([]);
  const [events, setEvents] = useState([]);
  const [selectedDestinations, setSelectedDestinations] = useState([]);
  const [selectedEvents, setSelectedEvents] = useState([]);
  const [placeSearchText, setPlaceSearchText] = useState('');
  const [filteredPlaces, setFilteredPlaces] = useState([]);
  const [eventSearchText, setEventSearchText] = useState('');
  const [filteredEvents, setFilteredEvents] = useState([]);
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [isStartPickerVisible, setStartPickerVisibility] = useState(false);
  const [isEndPickerVisible, setEndPickerVisibility] = useState(false);
  const [editingTripKey, setEditingTripKey] = useState(null);
  const [userAddress, setUserAddress] = useState('');
  const [userCoords, setUserCoords] = useState(null);
  const [isGeocoding, setIsGeocoding] = useState(false);

  // New: Error state for form validation
  const [formError, setFormError] = useState('');

  // Fetch trips
  useEffect(() => {
    if (!userId) return;
    const itineraryRef = dbRef(db, `users/${userId}/itinerary`);
    const unsubscribe = onValue(itineraryRef, snapshot => {
      const data = snapshot.val();
      if (data) setTrips(Object.entries(data));
      else setTrips([]);
    });
    return () => unsubscribe();
  }, [userId]);

  // Fetch attractions, businesses, and events
  useEffect(() => {
    fetchAttractions();
    fetchBusinesses();
    fetchEvents();
  }, []);

  const fetchAttractions = async () => {
    const attractionsRef = dbRef(db, 'attractions');
    const snapshot = await get(attractionsRef);
    const data = snapshot.val();
    if (!data) {
      setAttractions([]);
      return;
    }
    const list = Object.values(data).map(a => ({
      ...a,
      id: a.attractionId ? String(a.attractionId) : undefined,
      type: 'attraction'
    }));
    setAttractions(list);
  };

  const fetchBusinesses = async () => {
    const businessesRef = dbRef(db, 'businesses');
    const snapshot = await get(businessesRef);
    const data = snapshot.val();
    if (!data) {
      setBusinesses([]);
      return;
    }
    const list = Object.values(data)
      .flatMap(ownerObj =>
        Object.entries(ownerObj).map(([key, business]) => ({
          ...business,
          id: key,
          type: 'business'
        }))
      );
    setBusinesses(list);
  };

  const fetchEvents = async () => {
    const eventsRef = dbRef(db, 'events');
    const snapshot = await get(eventsRef);
    const data = snapshot.val();
    if (!data) {
      setEvents([]);
      return;
    }
    setEvents(Object.values(data));
  };

  // Place search logic
  useEffect(() => {
    if (!placeSearchText) {
      setFilteredPlaces([]);
      return;
    }
    const all = [...attractions, ...businesses];
    const filtered = all.filter(item =>
      (item.attractionName || item.business_name || '').toLowerCase().includes(placeSearchText.toLowerCase())
    );
    setFilteredPlaces(filtered);
  }, [placeSearchText, attractions, businesses]);

  // Event search logic
  useEffect(() => {
    if (!eventSearchText) {
      setFilteredEvents([]);
      return;
    }
    const filtered = events.filter(event =>
      (event.event_name || '').toLowerCase().includes(eventSearchText.toLowerCase())
    );
    setFilteredEvents(filtered);
  }, [eventSearchText, events]);

  // Geocode address to lat/lng using OpenStreetMap Nominatim API (web & fallback)
  const geocodeAddress = async (address) => {
    setIsGeocoding(true);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(address)}`;
      const res = await fetch(url);
      const data = await res.json();
      if (data && data.length > 0) {
        setUserCoords({
          latitude: parseFloat(data[0].lat),
          longitude: parseFloat(data[0].lon),
        });
      } else {
        Alert.alert('Address not found', 'Please enter a valid address.');
        setUserCoords(null);
      }
    } catch (e) {
      Alert.alert('Error', 'Failed to geocode address.');
      setUserCoords(null);
    }
    setIsGeocoding(false);
  };

  // Get current location (mobile only)
  const getCurrentLocation = async () => {
    setIsGeocoding(true);
    try {
      let { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission denied', 'Location permission is required.');
        setIsGeocoding(false);
        return;
      }
      let location = await Location.getCurrentPositionAsync({});
      setUserCoords({
        latitude: location.coords.latitude,
        longitude: location.coords.longitude,
      });
    } catch (e) {
      Alert.alert('Error', 'Failed to get current location.');
      setUserCoords(null);
    }
    setIsGeocoding(false);
  };

  // Modified getSuggestedRoute to start from userCoords if available
  function getSuggestedRouteWithUser(points) {
    if (!userCoords || points.length === 0) return getSuggestedRoute(points);
    const route = [];
    const visited = new Set();
    let current = { ...userCoords, id: 'user', type: 'user' };
    while (route.length < points.length) {
      let nearest = null;
      let minDist = Infinity;
      for (const p of points) {
        const key = p.id ? p.id + (p.type || '') : p.event_id;
        if (visited.has(key)) continue;
        const dist = getDistance(current.latitude, current.longitude, p.latitude, p.longitude);
        if (dist < minDist) {
          minDist = dist;
          nearest = p;
        }
      }
      if (nearest) {
        route.push(nearest);
        visited.add(nearest.id ? nearest.id + (nearest.type || '') : nearest.event_id);
        current = nearest;
      } else {
        break;
      }
    }
    return route;
  }

  // Update handleSaveTrip to reset form only after successful save
  const handleSaveTrip = async () => {
    setFormError('');
    if (!tripName) {
      setFormError('Please enter a trip name.');
      return;
    }
    if (selectedDestinations.length === 0 && selectedEvents.length === 0) {
      setFormError('Please select at least one destination or event.');
      return;
    }
    if (!startDate) {
      setFormError('Please select a start date.');
      return;
    }
    if (!endDate) {
      setFormError('Please select an end date.');
      return;
    }
    const safeStartDate = startDate instanceof Date ? startDate : new Date(startDate);
    const safeEndDate = endDate instanceof Date ? endDate : new Date(endDate);

    // Fetch lat/lng for each destination and event
    const destinationsWithCoords = [];
    for (const dest of selectedDestinations) {
      let data;
      if (dest.type === 'attraction') {
        const snap = await get(dbRef(db, `attractions/${dest.id}`));
        data = snap.val();
      } else {
        const snap = await get(dbRef(db, `businesses/${dest.ownerId}/${dest.id}`));
        data = snap.val();
      }
      if (data && data.latitude && data.longitude) {
        destinationsWithCoords.push({
          ...dest,
          latitude: data.latitude,
          longitude: data.longitude,
        });
      }
    }
    for (const event of selectedEvents) {
      const snap = await get(dbRef(db, `events/${event.event_id}`));
      const data = snap.val();
      if (data && data.latitude && data.longitude) {
        destinationsWithCoords.push({
          ...event,
          type: 'event',
          latitude: data.latitude,
          longitude: data.longitude,
          name: event.event_name,
        });
      }
    }

    // Calculate suggested route and distance (with user location if available)
    const suggestedRoute = getSuggestedRouteWithUser(destinationsWithCoords);
    const totalDistance = userCoords
      ? getDistance(userCoords.latitude, userCoords.longitude, suggestedRoute[0].latitude, suggestedRoute[0].longitude) +
        getTotalDistance(suggestedRoute)
      : getTotalDistance(suggestedRoute);

    console.log('Saving trip with route:', suggestedRoute);
    console.log('Total distance:', totalDistance);

    // Save to database under the logged-in user
    const newTrip = {
      tripName,
      startDate: safeStartDate.toLocaleDateString(),
      endDate: safeEndDate.toLocaleDateString(),
      route: suggestedRoute,
      totalDistance,
      timestamp: Date.now(),
    };
    if (editingTripKey) {
      const itineraryRef = dbRef(db, `users/${userId}/itinerary/${editingTripKey}`);
      await update(itineraryRef, newTrip);
    } else {
      const itineraryRef = dbRef(db, `users/${userId}/itinerary`);
      await push(itineraryRef, newTrip);
    }
    setFormError('');
    resetForm(); // <-- Reset form after save
    alert(editingTripKey ? 'Trip updated!' : 'Trip created!');
  };

  const handleEditTrip = (trip, key) => {
    setTripName(trip.tripName);
    // Split route into attractions/businesses and events for editing
    setSelectedDestinations((trip.route || []).filter(d => d.type !== 'event'));
    setSelectedEvents((trip.route || []).filter(d => d.type === 'event'));
    setStartDate(new Date(trip.startDate));
    setEndDate(new Date(trip.endDate));
    setShowForm(true);
    setEditingTripKey(key);
  };

  const handleDeleteTrip = async (tripKey) => {
    const itineraryRef = dbRef(db, `users/${userId}/itinerary/${tripKey}`);
    await remove(itineraryRef);
  };

  const resetForm = () => {
    setTripName('');
    setSelectedDestinations([]);
    setSelectedEvents([]);
    setStartDate(null);
    setEndDate(null);
    setPlaceSearchText('');
    setFilteredPlaces([]);
    setEventSearchText('');
    setFilteredEvents([]);
    setShowForm(false);
    setEditingTripKey(null);
    setUserAddress('');
    setUserCoords(null);
    setFormError('');
  };

  // Replace your TripFormModal definition with this web-friendly version:
  const TripFormModal = () => {
    if (Platform.OS === 'web') {
      // Use a portal/modal library for web, or just a styled div for demo
      return showForm ? (
        <div
          style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(0,0,0,0.2)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontFamily: "'Segoe UI', Arial, sans-serif"
          }}
        >
          <div
            style={{
              background: '#fff',
              borderRadius: 16,
              padding: 32,
              minWidth: 340,
              maxWidth: 480,
              width: '90%',
              boxShadow: '0 2px 16px rgba(52,168,83,0.08)',
              margin: '60px 0',
              fontFamily: 'inherit'
            }}
          >
            <h2 style={{ textAlign: 'center', fontWeight: 700, marginBottom: 24 }}>
              {editingTripKey ? 'Edit Trip' : 'Create a Trip'}
            </h2>
            {formError && (
              <div style={{ color: '#E53935', marginBottom: 12, fontWeight: 600, textAlign: 'center' }}>
                {formError}
              </div>
            )}

            <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>Trip Name</label>
            <input
              style={{
                border: '1.5px solid #34A853',
                borderRadius: 8,
                padding: '12px 14px',
                marginBottom: 18,
                background: '#F6FFF7',
                width: '100%',
                fontSize: 16,
                fontFamily: 'inherit',
                boxSizing: 'border-box',
                outline: 'none',
                transition: 'border 0.2s',
              }}
              value={tripName}
              onChange={e => setTripName(e.target.value)}
              placeholder="Enter trip name"
              autoCapitalize="none"
              autoCorrect="off"
            />

            <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>Search for Attraction/Business</label>
            <div style={{ position: 'relative', marginBottom: 18, zIndex: 10 }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                border: '1.5px solid #34A853',
                borderRadius: 8,
                background: '#F6FFF7',
                padding: '0 10px',
                marginBottom: 4,
              }}>
                <Ionicons name="search" size={18} color="#34A853" style={{ marginRight: 6 }} />
                <input
                  style={{
                    border: 'none',
                    background: 'transparent',
                    outline: 'none',
                    flex: 1,
                    fontSize: 16,
                    fontFamily: 'inherit',
                    padding: '12px 0',
                  }}
                  value={placeSearchText}
                  onChange={e => setPlaceSearchText(e.target.value)}
                  placeholder="Search attractions or businesses..."
                  autoCapitalize="none"
                  autoCorrect="off"
                />
              </div>
              {placeSearchText.length > 0 && filteredPlaces.length > 0 && (
                <div style={{
                  maxHeight: 160,
                  background: '#fff',
                  borderRadius: 8,
                  border: '1.5px solid #34A853',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                  position: 'absolute',
                  top: 44,
                  left: 0,
                  width: '100%',
                  zIndex: 100,
                  overflowY: 'auto',
                }}>
                  {filteredPlaces.map((item, idx) => (
                    <div
                      key={item.id + item.type}
                      style={{
                        padding: '12px 16px',
                        borderBottom: '1px solid #eee',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                      onClick={() => {
                        if (!selectedDestinations.some(d => d.id === item.id && d.type === item.type)) {
                          setSelectedDestinations([...selectedDestinations, item]);
                        }
                        setPlaceSearchText('');
                      }}
                    >
                      {item.attractionName || item.business_name}{' '}
                      <span style={{ color: '#888', fontSize: 13 }}>
                        ({item.type === 'attraction' ? 'Attraction' : 'Business'})
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedDestinations.length > 0 && (
              <div style={{ margin: '8px 0' }}>
                <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>Selected Attractions/Businesses:</label>
                {selectedDestinations.map((dest, idx) => (
                  <div key={dest.id + dest.type} style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
                    <span>
                      {dest.attractionName || dest.business_name}{' '}
                      <span style={{ color: '#888', fontSize: 13 }}>
                        ({dest.type === 'attraction' ? 'Attraction' : 'Business'})
                      </span>
                    </span>
                    <button
                      onClick={() =>
                        setSelectedDestinations(selectedDestinations.filter(d => !(d.id === dest.id && d.type === dest.type)))
                      }
                      style={{ marginLeft: 8, background: 'none', border: 'none', cursor: 'pointer' }}
                      tabIndex={-1}
                    >
                      <Ionicons name="close-circle" size={18} color="#888" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>Search for Event</label>
            <div style={{ position: 'relative', marginBottom: 18, zIndex: 9 }}>
              <div style={{
                display: 'flex',
                alignItems: 'center',
                border: '1.5px solid #34A853',
                borderRadius: 8,
                background: '#F6FFF7',
                padding: '0 10px',
                marginBottom: 4,
              }}>
                <Ionicons name="search" size={18} color="#34A853" style={{ marginRight: 6 }} />
                <input
                  style={{
                    border: 'none',
                    background: 'transparent',
                    outline: 'none',
                    flex: 1,
                    fontSize: 16,
                    fontFamily: 'inherit',
                    padding: '12px 0',
                  }}
                  value={eventSearchText}
                  onChange={e => setEventSearchText(e.target.value)}
                  placeholder="Search events..."
                  autoCapitalize="none"
                  autoCorrect="off"
                />
              </div>
              {eventSearchText.length > 0 && filteredEvents.length > 0 && (
                <div style={{
                  maxHeight: 160,
                  background: '#fff',
                  borderRadius: 8,
                  border: '1.5px solid #34A853',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.08)',
                  position: 'absolute',
                  top: 44,
                  left: 0,
                  width: '100%',
                  zIndex: 100,
                  overflowY: 'auto',
                }}>
                  {filteredEvents.map((item, idx) => (
                    <div
                      key={item.event_id}
                      style={{
                        padding: '12px 16px',
                        borderBottom: '1px solid #eee',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                      onClick={() => {
                        if (!selectedEvents.some(e => e.event_id === item.event_id)) {
                          setSelectedEvents([...selectedEvents, item]);
                        }
                        setEventSearchText('');
                      }}
                    >
                      {item.event_name}
                      <span style={{ color: '#888', fontSize: 13 }}> (Event)</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selectedEvents.length > 0 && (
              <div style={{ margin: '8px 0' }}>
                <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>Selected Events:</label>
                {selectedEvents.map((event, idx) => (
                  <div key={event.event_id} style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
                    <span>
                      {event.event_name}
                      <span style={{ color: '#888', fontSize: 13 }}> (Event)</span>
                    </span>
                    <button
                      onClick={() =>
                        setSelectedEvents(selectedEvents.filter(e => e.event_id !== event.event_id))
                      }
                      style={{ marginLeft: 8, background: 'none', border: 'none', cursor: 'pointer' }}
                      tabIndex={-1}
                    >
                      <Ionicons name="close-circle" size={18} color="#888" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: 'flex', gap: 12, marginBottom: 18, flexWrap: 'wrap' }}>
              <div style={{ flex: 1, minWidth: 180 }}>
                <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>Start Date</label>
                <input
                  type="date"
                  value={startDate ? startDate.toISOString().substring(0, 10) : ''}
                  onChange={e => setStartDate(new Date(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: 8,
                    border: '1.5px solid #34A853',
                    fontSize: 16,
                    fontFamily: 'inherit',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
              <div style={{ flex: 1, minWidth: 180 }}>
                <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>End Date</label>
                <input
                  type="date"
                  value={endDate ? endDate.toISOString().substring(0, 10) : ''}
                  onChange={e => setEndDate(new Date(e.target.value))}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    borderRadius: 8,
                    border: '1.5px solid #34A853',
                    fontSize: 16,
                    fontFamily: 'inherit',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <label style={{ fontWeight: 600, marginBottom: 6, display: 'block' }}>
              Your Address or Location (for route suggestion)
            </label>
            <div style={{ display: 'flex', alignItems: 'center', marginBottom: 18 }}>
              <input
                style={{
                  border: '1.5px solid #34A853',
                  borderRadius: 8,
                  padding: '12px 14px',
                  background: '#F6FFF7',
                  width: '100%',
                  fontSize: 16,
                  fontFamily: 'inherit',
                  boxSizing: 'border-box',
                  outline: 'none',
                }}
                value={userAddress}
                onChange={e => setUserAddress(e.target.value)}
                placeholder="Enter your address"
                autoCapitalize="none"
                autoCorrect="off"
              />
              <button
                style={{
                  marginLeft: 8,
                  backgroundColor: '#34A853',
                  borderRadius: 8,
                  padding: 10,
                  alignItems: 'center',
                  justifyContent: 'center',
                  border: 'none',
                  cursor: 'pointer',
                  display: 'flex',
                }}
                onClick={() => geocodeAddress(userAddress)}
                disabled={isGeocoding || !userAddress}
              >
                {isGeocoding ? (
                  <span>Loading...</span>
                ) : (
                  <Ionicons name="search" size={20} color="#fff" />
                )}
              </button>
            </div>
            {userCoords && (
              <div style={{ color: '#34A853', marginTop: 8, marginBottom: 8, fontWeight: 500 }}>
                Latitude: {userCoords.latitude.toFixed(5)}, Longitude: {userCoords.longitude.toFixed(5)}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>
              <button
                style={{
                  backgroundColor: '#34A853',
                  borderRadius: 20,
                  padding: '14px 0',
                  color: '#fff',
                  fontWeight: 700,
                  fontSize: 18,
                  flex: 1,
                  marginRight: 8,
                  border: 'none',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
                onClick={handleSaveTrip}
              >
                {editingTripKey ? 'Update' : 'Save'}
              </button>
              <button
                style={{
                  backgroundColor: '#fff',
                  borderRadius: 20,
                  padding: '14px 0',
                  color: '#34A853',
                  fontWeight: 700,
                  fontSize: 18,
                  flex: 1,
                  marginLeft: 8,
                  border: '1.5px solid #34A853',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
                onClick={resetForm}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      ) : null;
    }

    // ...existing mobile/modal code for non-web platforms...
    return (
      <Modal
        visible={showForm}
        animationType="fade"
        transparent={true}
        onRequestClose={resetForm}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContentStatic}>
            <Text style={styles.header}>{editingTripKey ? 'Edit Trip' : 'Create a Trip'}</Text>
            {formError ? (
              <Text style={{ color: '#E53935', marginBottom: 8, fontWeight: 'bold', textAlign: 'center' }}>
                {formError}
              </Text>
            ) : null}
            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingBottom: 16 }}
            >
              <Text style={styles.label}>Trip Name</Text>
              <TextInput
                style={styles.input}
                value={tripName}
                onChangeText={setTripName}
                placeholder="Enter trip name"
                placeholderTextColor="#A5D6A7"
                autoCapitalize="none"
                autoCorrect={false}
              />

              <Text style={styles.label}>Search for Attraction/Business</Text>
              <View style={{ position: 'relative', marginBottom: 16, zIndex: 10 }}>
                <View style={styles.searchRow}>
                  <Ionicons name="search" size={18} color="#34A853" style={{ marginRight: 6 }} />
                  <TextInput
                    style={styles.searchInput}
                    value={placeSearchText}
                    onChangeText={setPlaceSearchText}
                    placeholder="Search attractions or businesses..."
                    placeholderTextColor="#A5D6A7"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
                {placeSearchText.length > 0 && filteredPlaces.length > 0 && (
                  <View style={styles.dropdownContainer}>
                    <ScrollView style={{ maxHeight: 160 }}>
                      {filteredPlaces.map((item, idx) => (
                        <TouchableOpacity
                          key={item.id + item.type}
                          style={styles.dropdownItem}
                          onPress={() => {
                            if (!selectedDestinations.some(d => d.id === item.id && d.type === item.type)) {
                              setSelectedDestinations([...selectedDestinations, item]);
                            }
                            setPlaceSearchText('');
                          }}
                        >
                          <Text>
                            {item.attractionName || item.business_name}{' '}
                            <Text style={{ color: '#888', fontSize: 12 }}>
                              ({item.type === 'attraction' ? 'Attraction' : 'Business'})
                            </Text>
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>

              {selectedDestinations.length > 0 && (
                <View style={{ marginVertical: 8 }}>
                  <Text style={styles.label}>Selected Attractions/Businesses:</Text>
                  {selectedDestinations.map((dest, idx) => (
                    <View key={dest.id + dest.type} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                      <Text>
                        {dest.attractionName || dest.business_name}{' '}
                        <Text style={{ color: '#888', fontSize: 12 }}>
                          ({dest.type === 'attraction' ? 'Attraction' : 'Business'})
                        </Text>
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          setSelectedDestinations(selectedDestinations.filter(d => !(d.id === dest.id && d.type === dest.type)))
                        }
                        style={{ marginLeft: 8 }}
                      >
                        <Ionicons name="close-circle" size={18} color="#888" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              <Text style={styles.label}>Search for Event</Text>
              <View style={{ position: 'relative', marginBottom: 16, zIndex: 9 }}>
                <View style={styles.searchRow}>
                  <Ionicons name="search" size={18} color="#34A853" style={{ marginRight: 6 }} />
                  <TextInput
                    style={styles.searchInput}
                    value={eventSearchText}
                    onChangeText={setEventSearchText}
                    placeholder="Search events..."
                    placeholderTextColor="#A5D6A7"
                    autoCapitalize="none"
                    autoCorrect={false}
                  />
                </View>
                {eventSearchText.length > 0 && filteredEvents.length > 0 && (
                  <View style={styles.dropdownContainer}>
                    <ScrollView style={{ maxHeight: 160 }}>
                      {filteredEvents.map((item, idx) => (
                        <TouchableOpacity
                          key={item.event_id}
                          style={styles.dropdownItem}
                          onPress={() => {
                            if (!selectedEvents.some(e => e.event_id === item.event_id)) {
                              setSelectedEvents([...selectedEvents, item]);
                            }
                            setEventSearchText('');
                          }}
                        >
                          <Text>
                            {item.event_name}
                            <Text style={{ color: '#888', fontSize: 12 }}> (Event)</Text>
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </View>

              {selectedEvents.length > 0 && (
                <View style={{ marginVertical: 8 }}>
                  <Text style={styles.label}>Selected Events:</Text>
                  {selectedEvents.map((event, idx) => (
                    <View key={event.event_id} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
                      <Text>
                        {event.event_name}
                        <Text style={{ color: '#888', fontSize: 12 }}> (Event)</Text>
                      </Text>
                      <TouchableOpacity
                        onPress={() =>
                          setSelectedEvents(selectedEvents.filter(e => e.event_id !== event.event_id))
                        }
                        style={{ marginLeft: 8 }}
                      >
                        <Ionicons name="close-circle" size={18} color="#888" />
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
              )}

              <Text style={styles.label}>Start Date</Text>
              {Platform.OS === 'web' ? (
                <input
                  type="date"
                  value={startDate ? startDate.toISOString().substring(0, 10) : ''}
                  onChange={e => setStartDate(new Date(e.target.value))}
                  style={{ marginBottom: 8, padding: 10, borderRadius: 10, borderColor: '#34A853', borderWidth: 1 }}
                />
              ) : (
                <View>
                  <TouchableOpacity
                    style={styles.dateInput}
                    onPress={() => setStartPickerVisibility(true)}
                  >
                    <Ionicons name="calendar" size={18} color="#34A853" style={{ marginRight: 6 }} />
                    <Text>
                      {startDate ? startDate.toLocaleDateString() : 'Select start date'}
                    </Text>
                  </TouchableOpacity>
                  <DateTimePickerModal
                    isVisible={isStartPickerVisible}
                    mode="date"
                    onConfirm={date => {
                      setStartDate(date);
                      setStartPickerVisibility(false);
                    }}
                    onCancel={() => setStartPickerVisibility(false)}
                  />
                </View>
              )}

              <Text style={styles.label}>End Date</Text>
              {Platform.OS === 'web' ? (
                <input
                  type="date"
                  value={endDate ? endDate.toISOString().substring(0, 10) : ''}
                  onChange={e => setEndDate(new Date(e.target.value))}
                  style={{ marginBottom: 8, padding: 10, borderRadius: 10, borderColor: '#34A853', borderWidth: 1 }}
                />
              ) : (
                <>
                  <TouchableOpacity
                    style={styles.dateInput}
                    onPress={() => setEndPickerVisibility(true)}
                  >
                    <Ionicons name="calendar" size={18} color="#34A853" style={{ marginRight: 6 }} />
                    <Text>
                      {endDate ? endDate.toLocaleDateString() : 'Select end date'}
                    </Text>
                  </TouchableOpacity>
                  <DateTimePickerModal
                    isVisible={isEndPickerVisible}
                    mode="date"
                    onConfirm={date => {
                      setEndDate(date);
                      setEndPickerVisibility(false);
                    }}
                    onCancel={() => setEndPickerVisibility(false)}
                  />
                </>
              )}

              <Text style={styles.label}>Your Address or Location (for route suggestion)</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={userAddress}
                  onChangeText={setUserAddress}
                  placeholder="Enter your address"
                  placeholderTextColor="#A5D6A7"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <TouchableOpacity
                  style={{
                    marginLeft: 8,
                    backgroundColor: '#34A853',
                    borderRadius: 8,
                    padding: 10,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                  onPress={() => geocodeAddress(userAddress)}
                  disabled={isGeocoding || !userAddress}
                >
                  {isGeocoding ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Ionicons name="search" size={20} color="#fff" />
                  )}
                </TouchableOpacity>
                {Platform.OS !== 'web' && (
                  <TouchableOpacity
                    style={{
                      marginLeft: 8,
                      backgroundColor: '#FFA726',
                      borderRadius: 8,
                      padding: 10,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    onPress={getCurrentLocation}
                    disabled={isGeocoding}
                  >
                    <Ionicons name="locate" size={20} color="#fff" />
                  </TouchableOpacity>
                )}
              </View>
              {userCoords && (
                <Text style={{ color: '#34A853', marginTop: 8, marginBottom: 8, fontWeight: 'bold', textAlign: 'left' }}>
                  Latitude: {userCoords.latitude.toFixed(5)}, Longitude: {userCoords.longitude.toFixed(5)}
                </Text>
              )}

              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 16 }}>
                <TouchableOpacity style={[styles.createButton, { flex: 1, marginRight: 8 }]} onPress={handleSaveTrip}>
                  <Text style={styles.createButtonText}>{editingTripKey ? 'Update' : 'Save'}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.cancelButton, { flex: 1, marginLeft: 8 }]} onPress={resetForm}>
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>
    );
  };

  const TripCard = React.memo(function TripCard({ trip, handleEditTrip, handleDeleteTrip }) {
    return (
      <View key={trip.id} style={styles.tripCard}>
        <Text style={styles.tripName}>{trip.tripName}</Text>
        <Text style={styles.tripDates}>{trip.startDate} - {trip.endDate}</Text>
        {trip.route && trip.route.length === 1 && (
          <View style={{ marginTop: 12, marginBottom: 8 }}>
            <Text style={{ fontWeight: 'bold', color: '#34A853', fontSize: 16 }}>
              Destination
            </Text>
            <Text style={{ color: '#222', fontSize: 15, marginLeft: 8 }}>
              {trip.route[0].attractionName || trip.route[0].business_name || trip.route[0].event_name || trip.route[0].name}
            </Text>
          </View>
        )}
        {trip.route && trip.route.length > 1 && (
          <View style={{ marginTop: 12, marginBottom: 8 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
              <Text style={{ fontWeight: 'bold', color: '#34A853', fontSize: 16 }}>
                Suggested Route for You
              </Text>
              <Text style={{ color: '#222', fontWeight: 'bold', fontSize: 16 }}>
                Distance: {trip.totalDistance?.toFixed(2)} km
              </Text>
            </View>
            {trip.route.map((dest, i) => (
              <Text key={(dest.id ? dest.id + (dest.type || '') : dest.event_id) + i} style={{ color: '#222', fontSize: 15, marginLeft: 8 }}>
                {i + 1}. {dest.attractionName || dest.business_name || dest.event_name || dest.name}
                {dest.type === 'event' && <Text style={{ color: '#888', fontSize: 12 }}> (Event)</Text>}
              </Text>
            ))}
          </View>
        )}
        <View style={{ flexDirection: 'row', marginTop: 8 }}>
          <TouchableOpacity
            style={[styles.createButton, { flex: 1, marginRight: 8, backgroundColor: '#FFA726' }]}
            onPress={() => handleEditTrip(trip, keyProp)}
          >
            <Text style={styles.createButtonText}>Edit</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.cancelButton, { flex: 1, marginLeft: 8, borderColor: '#E53935' }]}
            onPress={() => handleDeleteTrip(keyProp)}
          >
            <Text style={[styles.cancelButtonText, { color: '#E53935' }]}>Delete</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  });

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: '#F6FFF7' }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 60 : 0}
    >
      <View style={{ flex: 1 }}>
        <Text style={styles.header}>My Trips</Text>
        {trips.length === 0 ? (
          <View style={styles.emptyBox}>
            <Ionicons name="airplane-outline" size={48} color="#34A853" />
            <Text style={styles.emptyText}>You have no trips yet. Start planning your adventure!</Text>
            <TouchableOpacity
              style={[
                styles.createButton,
                {
                  alignSelf: 'center',
                  width: '100%',
                  maxWidth: 600,
                  marginBottom: 24,
                },
              ]}
              onPress={() => setShowForm(true)}
            >
              <Text style={styles.createButtonText}>Create a Trip</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <ScrollView contentContainerStyle={{ paddingBottom: 80 }}>
              {trips.map(([key, trip]) => (
                <TripCard
                  key={key}
                  trip={trip}
                  handleEditTrip={handleEditTrip}
                  handleDeleteTrip={handleDeleteTrip}
                />
              ))}
            </ScrollView>
            <TouchableOpacity
              style={[
                styles.createButton,
                {
                  alignSelf: 'center',
                  width: '100%',
                  maxWidth: 600,
                  marginBottom: 24,
                },
              ]}
              onPress={() => setShowForm(true)}
            >
              <Text style={styles.createButtonText}>Create a Trip</Text>
            </TouchableOpacity>
          </>
        )}
        <TripFormModal />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#F6FFF7' },
  header: { fontSize: 24, fontWeight: 'bold', marginBottom: 10, alignSelf: 'center' },
  createButton: {
    backgroundColor: '#34A853',
    borderRadius: 20,
    padding: 12,
    alignItems: 'center',
    marginBottom: 18,
  },
  createButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 18 },
  cancelButton: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 12,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#34A853',
    marginBottom: 18,
  },
  cancelButtonText: { color: '#34A853', fontWeight: 'bold', fontSize: 18 },
  form: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    shadowColor: '#34A853',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
    position: 'relative',
  },
  label: { fontWeight: 'bold', marginTop: 10, marginBottom: 4, color: '#222' },
  input: {
    borderWidth: 1,
    borderColor: '#34A853',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    backgroundColor: '#F6FFF7',
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#34A853',
    borderRadius: 10,
    paddingHorizontal: 8,
    backgroundColor: '#F6FFF7',
    marginBottom: 4,
    zIndex: 2,
  },
  searchInput: { flex: 1, padding: 8, fontSize: 16, backgroundColor: 'transparent' },
  dropdownContainer: {
    maxHeight: 160,
    backgroundColor: '#fff',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#34A853',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 10,
    position: 'absolute',
    top: 48,
    left: 0,
    width: '100%',
    zIndex: 100,
    overflow: 'hidden',
  },
  dropdownItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  dateInput: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#34A853',
    borderRadius: 10,
    padding: 10,
    marginBottom: 8,
    backgroundColor: '#F6FFF7',
  },
  emptyBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 60,
    padding: 24,
    backgroundColor: '#fff',
    borderRadius: 16,
    marginHorizontal: 20,
    shadowColor: '#34A853',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  emptyText: {
    fontSize: 16,
    color: '#888',
    marginVertical: 16,
    textAlign: 'center',
  },
  tripCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginVertical: 8,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 600,
    shadowColor: '#34A853',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  tripName: { fontWeight: 'bold', fontSize: 18, color: '#222' },
  tripAttraction: { color: '#34A853', marginTop: 4, fontSize: 16 },
  tripDates: { color: '#888', marginTop: 2, fontSize: 14 },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.2)',
  },
  modalContentStatic: {
    width: '90%',
    alignSelf: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    shadowColor: '#34A853',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 4,
    marginTop: 60,
    marginBottom: 60,
  },
});
