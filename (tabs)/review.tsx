import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, Alert, FlatList, Image } from 'react-native';
import { FontAwesome } from '@expo/vector-icons';
import { getDatabase, ref, push, onValue, get } from 'firebase/database';
import { useAuth } from '../../context/AuthContext';

const GREEN = '#34A853';

export default function ReviewScreen() {
  const { user } = useAuth();
  const [searchText, setSearchText] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [selected, setSelected] = useState(null); // {type, id, name}
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [loading, setLoading] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [placeImage, setPlaceImage] = useState<string | null>(null);

  // Fetch all attractions, businesses, and events for searching
  useEffect(() => {
    const db = getDatabase();
    const fetchAll = async () => {
      let all = [];

      // Attractions
      await new Promise((resolve) => {
        onValue(ref(db, 'attractions'), (snapshot) => {
          const data = snapshot.val();
          if (data) {
            Object.values(data).forEach((item: any) => {
              if (item.attractionId && item.attractionName) {
                all.push({
                  type: 'attraction',
                  id: item.attractionId,
                  name: item.attractionName,
                });
              }
            });
          }
          resolve();
        }, { onlyOnce: true });
      });

      // Businesses (flatten nested by owner)
      await new Promise((resolve) => {
        onValue(ref(db, 'businesses'), (snapshot) => {
          const data = snapshot.val();
          if (data) {
            Object.values(data).forEach((ownerObj: any) => {
              Object.entries(ownerObj).forEach(([key, business]: any) => {
                if (business.business_name) {
                  all.push({
                    type: 'business',
                    id: key,
                    name: business.business_name,
                  });
                }
              });
            });
          }
          resolve();
        }, { onlyOnce: true });
      });

      // Events
      await new Promise((resolve) => {
        onValue(ref(db, 'events'), (snapshot) => {
          const data = snapshot.val();
          if (data) {
            Object.values(data).forEach((item: any) => {
              if (item.event_id && item.event_name) {
                all.push({
                  type: 'event',
                  id: item.event_id,
                  name: item.event_name,
                });
              }
            });
          }
          resolve();
        }, { onlyOnce: true });
      });

      setSearchResults(all);
    };
    fetchAll();
  }, []);

  // Filter search results as user types
  const filteredResults = searchResults.filter(item =>
    item.name?.toLowerCase().includes(searchText.toLowerCase())
  );

  // Fetch reviews and image for selected item
  useEffect(() => {
    if (!selected) {
      setReviews([]);
      setPlaceImage(null);
      return;
    }
    const db = getDatabase();
    const reviewRef = ref(db, `reviews/${selected.type}/${selected.id}`);
    const unsub = onValue(reviewRef, (snapshot) => {
      const data = snapshot.val();
      setReviews(data ? Object.values(data) : []);
    });

    // Fetch image for attraction or business
    const fetchImage = async () => {
      if (selected.type === 'attraction') {
        const snap = await get(ref(db, `attractions/${selected.id}`));
        setPlaceImage(snap.exists() && snap.val().image ? snap.val().image : null);
      } else if (selected.type === 'business') {
        // Businesses may be nested by owner, so search all
        const businessesSnap = await get(ref(db, 'businesses'));
        let found = null;
        if (businessesSnap.exists()) {
          Object.values(businessesSnap.val()).forEach((ownerObj: any) => {
            Object.entries(ownerObj).forEach(([key, business]: any) => {
              if (key === selected.id && business.image) {
                found = business.image;
              }
            });
          });
        }
        setPlaceImage(found);
      } else {
        setPlaceImage(null);
      }
    };
    fetchImage();

    return () => unsub();
  }, [selected]);

  const handleSubmit = async () => {
    if (!selected) {
      Alert.alert('Please select a place or event to review.');
      return;
    }
    if (rating === 0 || comment.trim() === '') {
      Alert.alert('Please complete all fields.');
      return;
    }
    if (!user) {
      Alert.alert('You must be signed in to submit a review.');
      return;
    }
    setLoading(true);
    try {
      const db = getDatabase();
      const reviewRef = ref(db, `reviews/${selected.type}/${selected.id}`);
      await push(reviewRef, {
        reviewer_name: user.displayName || user.email || 'Anonymous',
        userId: user.uid,
        rating,
        comment,
        date: new Date().toISOString().split('T')[0],
      });
      Alert.alert('Review Submitted', `Thank you for your feedback!`);
      setRating(0);
      setComment('');
    } catch (e) {
      Alert.alert('Error', 'Failed to submit review.');
    }
    setLoading(false);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Search & Review</Text>
      <TextInput
        style={styles.input}
        placeholder="Search attractions, businesses, or events..."
        value={searchText}
        onChangeText={setSearchText}
      />
      {searchText.length > 0 && (
        <FlatList
          data={filteredResults}
          keyExtractor={(_, idx) => idx.toString()}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={[
                styles.resultItem,
                selected && selected.type === item.type && selected.id === item.id && { backgroundColor: '#E8F5E9' }
              ]}
              onPress={() => setSelected(item)}
            >
              <Text style={{ fontWeight: 'bold', color: GREEN }}>{item.name}</Text>
              <Text style={{ color: '#888', fontSize: 13 }}>{item.type.charAt(0).toUpperCase() + item.type.slice(1)}</Text>
            </TouchableOpacity>
          )}
          style={{ maxHeight: 180, marginBottom: 10 }}
          ListEmptyComponent={<Text style={{ textAlign: 'center', color: '#888' }}>No results found.</Text>}
        />
      )}

      {selected && (
        <>
          {placeImage ? (
            <Image
              source={{ uri: placeImage }}
              style={styles.placeImage}
              resizeMode="cover"
            />
          ) : (
            <View style={styles.imageBox}>
              <Text style={styles.imageIcon}>🖼️</Text>
            </View>
          )}
          <Text style={styles.placeName}>{selected.name}</Text>
          <Text style={styles.ratingLabel}>How would you rate your experience?</Text>
          <View style={styles.stars}>
            {[1, 2, 3, 4, 5].map((star) => (
              <TouchableOpacity key={star} onPress={() => setRating(star)} disabled={loading}>
                <FontAwesome
                  name={star <= rating ? 'star' : 'star-o'}
                  size={32}
                  color="#FFD700"
                />
              </TouchableOpacity>
            ))}
          </View>
          <TextInput
            style={styles.commentInput}
            placeholder="Comments Here..."
            multiline
            value={comment}
            onChangeText={setComment}
            editable={!loading}
          />
          <TouchableOpacity style={styles.button} onPress={handleSubmit} disabled={loading}>
            <Text style={styles.buttonText}>{loading ? 'Submitting...' : 'Submit Review'}</Text>
          </TouchableOpacity>
          <Text style={styles.sectionTitle}>Recent Reviews</Text>
          <FlatList
            data={reviews}
            keyExtractor={(_, idx) => idx.toString()}
            renderItem={({ item }) => (
              <View style={styles.reviewCard}>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <FontAwesome name="user-circle" size={20} color={GREEN} style={{ marginRight: 6 }} />
                  <Text style={styles.reviewer}>{item.reviewer_name || 'Anonymous'}</Text>
                  <Text style={styles.reviewDate}>  {item.date}</Text>
                </View>
                <View style={{ flexDirection: 'row', marginVertical: 2 }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <FontAwesome
                      key={star}
                      name={star <= item.rating ? 'star' : 'star-o'}
                      size={18}
                      color="#FFD700"
                    />
                  ))}
                </View>
                <Text style={styles.reviewComment}>{item.comment}</Text>
              </View>
            )}
            ListEmptyComponent={<Text style={{ textAlign: 'center', color: '#888', marginTop: 12 }}>No reviews yet.</Text>}
            style={{ marginTop: 20 }}
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 20, backgroundColor: '#fff' },
  title: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginBottom: 20, color: GREEN },
  input: {
    backgroundColor: '#F6FFF7',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#A5D6A7',
    fontSize: 16,
    marginBottom: 8,
  },
  resultItem: {
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    backgroundColor: '#fff',
  },
  imageBox: {
    height: 80, width: 80, borderWidth: 1, borderColor: '#999', alignSelf: 'center',
    justifyContent: 'center', alignItems: 'center', borderRadius: 10, marginTop: 10
  },
  imageIcon: { fontSize: 24 },
  placeName: { textAlign: 'center', fontSize: 16, fontWeight: 'bold', marginTop: 10, color: GREEN },
  ratingLabel: { marginTop: 24, textAlign: 'center', fontSize: 16, fontWeight: '500', color: GREEN },
  stars: { flexDirection: 'row', justifyContent: 'center', marginVertical: 12 },
  commentInput: {
    borderColor: GREEN, borderWidth: 1, borderRadius: 10, padding: 12, minHeight: 100,
    textAlignVertical: 'top', marginBottom: 16, backgroundColor: '#F6FFF7'
  },
  button: {
    backgroundColor: GREEN, padding: 16, borderRadius: 10, alignItems: 'center'
  },
  buttonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  sectionTitle: { fontSize: 18, fontWeight: 'bold', marginTop: 28, marginBottom: 8, color: GREEN },
  reviewCard: {
    backgroundColor: '#F6FFF7',
    borderRadius: 10,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#A5D6A7',
  },
  reviewer: { fontWeight: 'bold', color: GREEN },
  reviewDate: { color: '#888', fontSize: 12 },
  reviewComment: { marginTop: 4, fontSize: 15, color: '#333' },
  placeImage: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    marginTop: 10,
    marginBottom: 8,
    backgroundColor: '#e0e0e0',
    objectFit: 'cover', // for web
  },
});
