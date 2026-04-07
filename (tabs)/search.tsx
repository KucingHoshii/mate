import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView, ActivityIndicator, Platform, Image, TouchableOpacity } from 'react-native';
import { getDatabase, ref, get, onValue, push } from 'firebase/database';
import { Ionicons } from '@expo/vector-icons';
import { GoogleMap, Marker, useJsApiLoader } from '@react-google-maps/api';
import { getAuth } from 'firebase/auth';

const MAP_HEIGHT = 300;
const MAP_WIDTH = '100%';
const INITIAL_CENTER = { lat: 5.3294, lng: 103.1370 };
const GOOGLE_MAPS_API_KEY = 'AIzaSyALt3CWh7XSLzDnavoZNV-UTh4x9K-fhvY'; // Replace with your key

export default function SearchScreen() {
  const [searchText, setSearchText] = useState('');
  const [filteredPlaces, setFilteredPlaces] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [commentInputs, setCommentInputs] = useState<{ [key: string]: string }>({});
  const [commentLoading, setCommentLoading] = useState<{ [key: string]: boolean }>({});
  const [replyInputs, setReplyInputs] = useState<{ [reviewKey: string]: string }>({});
  const [replyLoading, setReplyLoading] = useState<{ [reviewKey: string]: boolean }>({});
  const [replies, setReplies] = useState<{ [reviewKey: string]: any[] }>({});

  const { isLoaded } = useJsApiLoader({
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
  });

  // Real-time replies loader
  useEffect(() => {
    // Clean up all listeners on unmount or when filteredPlaces changes
    const db = getDatabase();
    const listeners: any[] = [];

    filteredPlaces.forEach((place) => {
      (place.reviews || []).forEach((review: any, i: number) => {
        const reviewKey = place.id + place.type + (review.key || i.toString());
        const reviewId = review.key || i.toString();
        const repliesRef = ref(db, `reviews/${place.type}/${place.id}/${reviewId}/replies`);
        const listener = onValue(repliesRef, (snapshot) => {
          setReplies((prev) => ({
            ...prev,
            [reviewKey]: snapshot.exists() ? Object.values(snapshot.val()) : [],
          }));
        });
        listeners.push({ ref: repliesRef, listener });
      });
    });

    return () => {
      // Firebase v9+ does not require manual off for onValue if you use the returned unsubscribe
      listeners.forEach(({ listener }) => listener && typeof listener === 'function' && listener());
    };
  }, [filteredPlaces]);

  // Fetch places and reviews on search
  const handleSearch = async () => {
    if (!searchText.trim()) return;
    setLoading(true);
    setSearched(true);
    const db = getDatabase();
    const results: any[] = [];

    // Helper to fetch reviews for a place
    const fetchReviews = async (placeId: string, type: string) => {
      const reviewsRef = ref(db, `reviews/${type}/${placeId}`);
      const snapshot = await get(reviewsRef);
      if (snapshot.exists()) {
        return Object.values(snapshot.val());
      }
      return [];
    };

    // Attractions
    const attractionsSnap = await get(ref(db, 'attractions'));
    if (attractionsSnap.exists()) {
      Object.values(attractionsSnap.val()).forEach((a: any) => {
        if ((a.attractionName || '').toLowerCase().includes(searchText.toLowerCase())) {
          results.push({ ...a, id: a.attractionId, type: 'attraction', name: a.attractionName });
        }
      });
    }

    // Businesses
    const businessesSnap = await get(ref(db, 'businesses'));
    if (businessesSnap.exists()) {
      Object.values(businessesSnap.val()).forEach((ownerObj: any) => {
        Object.entries(ownerObj).forEach(([key, business]: any) => {
          if ((business.business_name || '').toLowerCase().includes(searchText.toLowerCase())) {
            results.push({
              ...business,
              id: key,
              type: 'business',
              name: business.business_name,
              business_category: business.business_category || '',
              business_loc: business.business_loc || '',
              image: business.image || business.image_url || '', // support both keys
            });
          }
        });
      });
    }

    // Events
    const eventsSnap = await get(ref(db, 'events'));
    if (eventsSnap.exists()) {
      Object.values(eventsSnap.val()).forEach((e: any) => {
        if ((e.event_name || '').toLowerCase().includes(searchText.toLowerCase())) {
          results.push({ ...e, id: e.event_id, type: 'event', name: e.event_name });
        }
      });
    }

    // Fetch reviews and replies for each result
    const resultsWithReviews = await Promise.all(
      results.map(async (place) => {
        const reviews = await fetchReviews(place.id, place.type);
        const reviewsWithReplies = await Promise.all(
          reviews.map(async (review: any, idx: number) => {
            const reviewId = review.key || idx.toString();
            const replies = await fetchReplies(place, reviewId);
            return { ...review, replies, key: reviewId };
          })
        );
        return { ...place, reviews: reviewsWithReplies };
      })
    );

    setFilteredPlaces(resultsWithReviews);
    setLoading(false);
  };

  // Center map on first result or default
  const mapCenter =
    filteredPlaces.length > 0 && filteredPlaces[0].latitude && filteredPlaces[0].longitude
      ? { lat: filteredPlaces[0].latitude, lng: filteredPlaces[0].longitude }
      : INITIAL_CENTER;

  const handleCommentChange = (placeKey: string, text: string) => {
    setCommentInputs(inputs => ({ ...inputs, [placeKey]: text }));
  };

  const handlePostComment = async (place: any) => {
    const placeKey = place.id + place.type;
    const comment = commentInputs[placeKey];
    if (!comment || !comment.trim()) return;
    setCommentLoading(l => ({ ...l, [placeKey]: true }));

    try {
      const db = getDatabase();
      const auth = getAuth();
      const user = auth.currentUser;
      const reviewRef = ref(db, `reviews/${place.type}/${place.id}`);
      const reviewObj = {
        comment,
        date: new Date().toISOString().substring(0, 10),
        reviewer_name: user?.displayName || user?.email || 'Anonymous',
        userId: user?.uid || '',
      };
      await push(reviewRef, reviewObj);

      // Refresh reviews for this place
      setFilteredPlaces(places =>
        places.map(p =>
          p.id === place.id && p.type === place.type
            ? { ...p, reviews: [...(p.reviews || []), reviewObj] }
            : p
        )
      );
      setCommentInputs(inputs => ({ ...inputs, [placeKey]: '' }));
    } catch (e) {
      alert('Failed to post comment.');
    }
    setCommentLoading(l => ({ ...l, [placeKey]: false }));
  };

  const handleReplyChange = (reviewKey: string, text: string) => {
    setReplyInputs(inputs => ({ ...inputs, [reviewKey]: text }));
  };

  const handlePostReply = async (place: any, reviewKey: string, reviewId: string) => {
    const reply = replyInputs[reviewKey];
    if (!reply || !reply.trim()) return;
    setReplyLoading(l => ({ ...l, [reviewKey]: true }));

    try {
      const db = getDatabase();
      const auth = getAuth();
      const user = auth.currentUser;
      const replyRef = ref(db, `reviews/${place.type}/${place.id}/${reviewId}/replies`);
      const replyObj = {
        reply,
        date: new Date().toISOString().substring(0, 10),
        replier_name: user?.displayName || user?.email || 'Anonymous',
        userId: user?.uid || '',
      };
      await push(replyRef, replyObj);

      // Optionally, update UI immediately (not strictly needed if you re-fetch reviews after comment)
      setFilteredPlaces(places =>
        places.map(p =>
          p.id === place.id && p.type === place.type
            ? {
                ...p,
                reviews: p.reviews.map((r: any, idx: number) =>
                  (r.key || idx.toString()) === reviewId
                    ? {
                        ...r,
                        replies: [...(r.replies || []), replyObj],
                      }
                    : r
                ),
              }
            : p
        )
      );
      setReplyInputs(inputs => ({ ...inputs, [reviewKey]: '' }));
    } catch (e) {
      alert('Failed to post reply.');
    }
    setReplyLoading(l => ({ ...l, [reviewKey]: false }));
  };

  // Helper to fetch replies for each review (add to your fetchReviews helper)
  const fetchReplies = async (place: any, reviewId: string) => {
    const db = getDatabase();
    const repliesRef = ref(db, `reviews/${place.type}/${place.id}/${reviewId}/replies`);
    const snapshot = await get(repliesRef);
    if (snapshot.exists()) {
      return Object.values(snapshot.val());
    }
    return [];
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#F6FFF7' }}>
      <Text style={styles.header}>Search Places</Text>
      <View style={styles.searchBox}>
        <Ionicons name="search" size={20} color="#34A853" style={{ marginRight: 8 }} />
        <TextInput
          style={styles.input}
          placeholder="Search for attractions, businesses, or events..."
          value={searchText}
          onChangeText={setSearchText}
          onSubmitEditing={handleSearch}
          placeholderTextColor="#A5D6A7"
          returnKeyType="search"
        />
      </View>

      <View style={styles.mapContainer}>
        {isLoaded ? (
          <GoogleMap
            mapContainerStyle={{ width: MAP_WIDTH, height: MAP_HEIGHT }}
            center={mapCenter}
            zoom={10}
          >
            {filteredPlaces.map(place =>
              place.latitude && place.longitude ? (
                <Marker
                  key={place.id + place.type}
                  position={{ lat: place.latitude, lng: place.longitude }}
                  title={place.name}
                  label={place.type.charAt(0).toUpperCase()}
                />
              ) : null
            )}
          </GoogleMap>
        ) : (
          <div style={{ height: MAP_HEIGHT, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            Loading map...
          </div>
        )}
      </View>

      {loading && <ActivityIndicator size="large" color="#34A853" style={{ marginTop: 20 }} />}

      <ScrollView style={{ flex: 1, marginTop: 10 }}>
        {!loading && !searched && (
          <Text style={{ textAlign: 'center', color: '#888', marginTop: 30 }}>
            Please enter a search term above.
          </Text>
        )}
        {!loading && searched && filteredPlaces.length === 0 && (
          <Text style={{ textAlign: 'center', color: '#888', marginTop: 30 }}>
            No places found.
          </Text>
        )}
        {filteredPlaces.map((place, idx) => {
          const placeKey = place.id + place.type;
          return (
            <View key={placeKey} style={styles.placeCardPretty}>
              {/* Place Image */}
              {(place.image || place.imageUrl) && (
                <View style={styles.imageWrapper}>
                  <Image
                    source={{ uri: place.image || place.imageUrl }}
                    style={styles.placeImage}
                    resizeMode="cover"
                  />
                </View>
              )}
              <View style={styles.cardHeader}>
                <Text style={styles.placeName}>{place.name}</Text>
                <Text style={styles.placeType}>
                  {place.type.charAt(0).toUpperCase() + place.type.slice(1)}
                </Text>
              </View>
              {place.description && (
                <Text style={styles.placeDesc}>{place.description}</Text>
              )}
              {place.type === 'business' && (
                <>
                  {place.business_category && (
                    <Text style={{ color: '#888', fontSize: 13, marginTop: 2 }}>
                      Category: {place.business_category}
                    </Text>
                  )}
                  {place.business_loc && (
                    <Text style={{ color: '#888', fontSize: 13, marginTop: 2 }}>
                      Location: {place.business_loc}
                    </Text>
                  )}
                </>
              )}
              {place.reviews && place.reviews.length > 0 && (
                <View style={styles.reviewSection}>
                  <Text style={styles.reviewTitle}>Reviews:</Text>
                  {place.reviews.map((review: any, i: number) => {
                    let reviewObj = review;
                    if (typeof review === 'string') {
                      try {
                        reviewObj = JSON.parse(review);
                      } catch {}
                    }
                    const reviewKey = place.id + place.type + (review.key || i.toString());
                    return (
                      <View key={i} style={styles.reviewBox}>
                        <Text style={styles.reviewText}>
                          {typeof reviewObj.comment === 'string'
                            ? reviewObj.comment
                            : typeof reviewObj.text === 'string'
                            ? reviewObj.text
                            : typeof review === 'string'
                            ? review
                            : '[Invalid review]'}
                        </Text>
                        {reviewObj.rating && (
                          <Text style={styles.reviewRating}>⭐ {reviewObj.rating}</Text>
                        )}
                        {reviewObj.reviewer_name && (
                          <Text style={styles.reviewUser}>{reviewObj.reviewer_name}</Text>
                        )}

                        {/* Real-time Replies */}
                        {replies[reviewKey] && replies[reviewKey].length > 0 && (
                          <View style={styles.replySection}>
                            {replies[reviewKey].map((reply: any, ridx: number) => (
                              <View key={ridx} style={styles.replyBox}>
                                <Text style={styles.replyText}>{reply.reply}</Text>
                                {reply.replier_name && (
                                  <Text style={styles.replyUser}>{reply.replier_name}</Text>
                                )}
                              </View>
                            ))}
                          </View>
                        )}

                        {/* Reply input */}
                        <View style={styles.replyInputRow}>
                          <TextInput
                            style={styles.replyInput}
                            value={replyInputs[reviewKey] || ''}
                            onChangeText={text => handleReplyChange(reviewKey, text)}
                            placeholder="Reply to this comment..."
                            placeholderTextColor="#A5D6A7"
                          />
                          <TouchableOpacity
                            style={styles.replyButton}
                            onPress={() => handlePostReply(place, reviewKey, review.key || i.toString())}
                            disabled={replyLoading[reviewKey]}
                          >
                            <Ionicons name="send" size={18} color="#fff" />
                          </TouchableOpacity>
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
              {/* Comment Section */}
              <View style={styles.commentSection}>
                <Text style={styles.commentTitle}>Add a Comment:</Text>
                <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                  <TextInput
                    style={styles.commentInput}
                    value={commentInputs[placeKey] || ''}
                    onChangeText={text => handleCommentChange(placeKey, text)}
                    placeholder="Write your comment..."
                    placeholderTextColor="#A5D6A7"
                  />
                  <TouchableOpacity
                    style={styles.commentButton}
                    onPress={() => handlePostComment(place)}
                    disabled={commentLoading[placeKey]}
                  >
                    <Ionicons name="send" size={20} color="#fff" />
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    fontSize: 24,
    fontWeight: 'bold',
    marginTop: 24,
    marginBottom: 10,
    alignSelf: 'center',
    color: '#222',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderColor: '#A5D6A7',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    marginHorizontal: 20,
    marginBottom: 10,
    marginTop: 4,
  },
  input: {
    flex: 1,
    padding: 12,
    fontSize: 16,
    backgroundColor: 'transparent',
  },
  mapContainer: {
    width: '100%',
    height: 300,
    borderRadius: 16,
    overflow: 'hidden',
    backgroundColor: '#eee',
    marginBottom: 10,
    alignSelf: 'center',
    justifyContent: 'center',
    marginLeft: 16,
    marginRight: 16,
  },
  placeCardPretty: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginHorizontal: 24,
    marginBottom: 18,
    shadowColor: '#34A853',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.10,
    shadowRadius: 8,
    elevation: 3,
    borderWidth: 1,
    borderColor: '#E8F5E9',
  },
  imageWrapper: {
    width: '100%',
    aspectRatio: 16 / 9, // or 16/9 for less panoramic
    borderRadius: 12,
    overflow: 'hidden',
    marginBottom: 10,
    backgroundColor: '#e0e0e0',
  },
  placeImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
    objectFit: 'cover', // for web, ignored on native
  },
  cardHeader: {
    borderBottomWidth: 1,
    borderBottomColor: '#E8F5E9',
    marginBottom: 8,
    paddingBottom: 6,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  placeName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#222',
    flex: 1,
  },
  placeType: {
    fontSize: 14,
    color: '#34A853',
    fontWeight: '600',
    marginLeft: 10,
  },
  placeDesc: {
    fontSize: 15,
    color: '#444',
    marginTop: 8,
    marginBottom: 6,
  },
  reviewSection: {
    marginTop: 10,
    backgroundColor: '#F6FFF7',
    borderRadius: 10,
    padding: 10,
  },
  reviewTitle: {
    fontWeight: 'bold',
    color: '#34A853',
    marginBottom: 4,
    fontSize: 15,
  },
  reviewBox: {
    marginBottom: 6,
    paddingBottom: 4,
    borderBottomWidth: 0.5,
    borderBottomColor: '#E0E0E0',
  },
  reviewText: {
    color: '#333',
    fontSize: 14,
  },
  reviewRating: {
    color: '#FFA726',
    fontSize: 13,
    marginTop: 2,
  },
  reviewUser: {
    color: '#888',
    fontSize: 12,
    marginTop: 2,
  },
  commentSection: {
    marginTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#E8F5E9',
    paddingTop: 10,
  },
  commentTitle: {
    fontWeight: 'bold',
    color: '#34A853',
    marginBottom: 4,
    fontSize: 15,
  },
  commentInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#A5D6A7',
    borderRadius: 8,
    padding: 8,
    fontSize: 14,
    backgroundColor: '#F6FFF7',
    marginRight: 8,
  },
  commentButton: {
    backgroundColor: '#34A853',
    borderRadius: 8,
    padding: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replySection: {
    marginTop: 8,
    marginLeft: 10,
    borderLeftWidth: 2,
    borderLeftColor: '#A5D6A7',
    paddingLeft: 8,
  },
  replyBox: {
    marginBottom: 4,
    backgroundColor: '#F0FFF0',
    borderRadius: 6,
    padding: 6,
  },
  replyText: {
    color: '#333',
    fontSize: 13,
  },
  replyUser: {
    color: '#888',
    fontSize: 11,
    marginTop: 2,
  },
  replyInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
  },
  replyInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#A5D6A7',
    borderRadius: 8,
    padding: 6,
    fontSize: 13,
    backgroundColor: '#F6FFF7',
    marginRight: 6,
  },
  replyButton: {
    backgroundColor: '#34A853',
    borderRadius: 8,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
