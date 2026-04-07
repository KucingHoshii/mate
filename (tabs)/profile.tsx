import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, TextInput, Alert, Image, Platform, ScrollView } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { router } from 'expo-router';
import { getDatabase, ref as dbRef, get, set, push, onValue } from 'firebase/database';
import * as ImagePicker from 'expo-image-picker';
import { auth } from '../../config/firebaseConfig';
import { signOut } from 'firebase/auth';
import DateTimePicker from '@react-native-community/datetimepicker';

const GREEN = '#34A853';
const LIGHT_GREEN = '#F6FFF7';
const AVATAR_PLACEHOLDER = 'https://ui-avatars.com/api/?name=User&background=34A853&color=fff&size=128';

export default function ProfileScreen() {
  const { user, logout: authLogout } = useAuth();
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [editPhoto, setEditPhoto] = useState('');
  const [editName, setEditName] = useState('');
  const [editContact, setEditContact] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAddress, setEditAddress] = useState('');
  const [editAbout, setEditAbout] = useState('');
  const [uploading, setUploading] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const fileInputRef = useRef(null);

  // Memories state
  const [memories, setMemories] = useState<any[]>([]);
  const [memoryImage, setMemoryImage] = useState<string | null>(null);
  const [memoryDestination, setMemoryDestination] = useState('');
  const [memoryDate, setMemoryDate] = useState<Date>(new Date());
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Fetch profile from Realtime Database
  useEffect(() => {
    if (user?.uid) {
      const db = getDatabase();
      const profileRef = dbRef(db, `users/${user.uid}/profile`);
      get(profileRef).then(snapshot => {
        if (snapshot.exists()) {
          setProfile(snapshot.val());
          setEditPhoto(snapshot.val().photoURL || '');
          setEditName(snapshot.val().displayName || '');
          setEditContact(snapshot.val().contact || '');
          setEditEmail(snapshot.val().email || user.email || '');
          setEditAddress(snapshot.val().address || '');
          setEditAbout(snapshot.val().about || '');
        }
        setLoading(false);
      }).catch(() => setLoading(false));
    } else {
      setLoading(false);
    }
    (async () => {
      await ImagePicker.requestCameraPermissionsAsync();
      await ImagePicker.requestMediaLibraryPermissionsAsync();
    })();
  }, [user]);

  // Fetch user's memories
  useEffect(() => {
    if (!user?.uid) return;
    const db = getDatabase();
    const memRef = dbRef(db, `users/${user.uid}/memories`);
    onValue(memRef, snapshot => {
      const data = snapshot.val();
      if (data) {
        setMemories(Object.values(data).reverse());
      } else {
        setMemories([]);
      }
    });
  }, [user]);

  const handleLogout = async () => {
    await authLogout();
    router.replace('/signin');
  };

  const handleEdit = () => setEditing(true);

  const handlePickPhoto = async () => {
    if (!editing) return;
    try {
      let result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [1, 1],
        base64: true,
        quality: 0.7,
      });

      if (!result.canceled && result.assets?.[0]?.base64) {
        const base64Image = `data:image/jpeg;base64,${result.assets[0].base64}`;
        setEditPhoto(base64Image);
        Alert.alert('Success', 'Image selected!');
      }
    } catch (error) {
      console.error('Image Picker error:', error);
      Alert.alert('Error', 'Failed to select photo.');
    }
  };

  // Web: handle file input change
  const handleFileChange = async (event) => {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onloadend = () => {
      setEditPhoto(reader.result); // Base64 string with data URI
      alert('Photo selected!');
    };
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    if (!editName || !editContact || !editEmail) {
      Alert.alert('Error', 'Please fill in all required fields.');
      return;
    }
    setLoading(true);
    try {
      const db = getDatabase();
      const profileRef = dbRef(db, `users/${user.uid}/profile`);
      const newProfile = {
        photoURL: editPhoto,
        displayName: editName,
        contact: editContact,
        email: editEmail,
        address: editAddress,
        about: editAbout,
      };
      await set(profileRef, newProfile);

      // Fetch the latest profile from the database
      const snapshot = await get(profileRef);
      if (snapshot.exists()) {
        setProfile(snapshot.val());
      }

      setEditing(false);
      Alert.alert('Success', 'Profile updated!');
    } catch (e) {
      Alert.alert('Error', 'Failed to update profile.');
      console.error('Save error:', e);
    }
    setLoading(false);
  };

  // --- Upload Your Memory Now Section ---
  const pickMemoryImage = async () => {
    try {
      let result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        base64: true,
        quality: 0.7,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        setMemoryImage(result.assets[0].base64 ? `data:image/jpeg;base64,${result.assets[0].base64}` : null);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to select image.');
    }
  };

  const uploadMemory = async () => {
    if (!memoryImage || !memoryDestination || !memoryDate) {
      Alert.alert('Error', 'Please fill in all fields and select an image.');
      return;
    }
    const db = getDatabase();
    const memRef = dbRef(db, `users/${user.uid}/memories`);
    await push(memRef, {
      image: memoryImage,
      destination: memoryDestination,
      date: memoryDate.toISOString().split('T')[0],
      uploadedAt: Date.now(),
    });
    setMemoryImage(null);
    setMemoryDestination('');
    setMemoryDate(new Date());
    Alert.alert('Memory uploaded!');
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <ActivityIndicator size="large" color={GREEN} />
      </View>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: '#fff' }} contentContainerStyle={{ paddingBottom: 40 }}>
      <View style={styles.container}>
        {/* Profile Section */}
        <View style={styles.avatarBox}>
          <TouchableOpacity onPress={handlePickPhoto} disabled={!editing || uploading}>
            <Image
              source={{
                uri: editPhoto || profile?.photoURL || AVATAR_PLACEHOLDER,
              }}
              style={styles.avatar}
            />
            {editing && (
              <View style={styles.editPhotoBadge}>
                <Text style={{ color: '#fff', fontSize: 12 }}>{uploading ? 'Uploading...' : 'Edit'}</Text>
              </View>
            )}
          </TouchableOpacity>
          {/* Web-only file input */}
          {Platform.OS === 'web' && (
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleFileChange}
              disabled={uploading}
            />
          )}
        </View>
        <Text style={styles.title}>My Profile</Text>

        <View style={styles.infoBox}>
          <Text style={styles.label}>Name</Text>
          {editing ? (
            <TextInput
              style={styles.input}
              value={editName}
              onChangeText={setEditName}
              placeholder="Name"
            />
          ) : (
            <Text style={styles.value}>{profile?.displayName || 'Tourist'}</Text>
          )}

          <Text style={styles.label}>Contact</Text>
          {editing ? (
            <TextInput
              style={styles.input}
              value={editContact}
              onChangeText={setEditContact}
              placeholder="Contact"
              keyboardType="phone-pad"
            />
          ) : (
            <Text style={styles.value}>{profile?.contact || '-'}</Text>
          )}

          <Text style={styles.label}>Email</Text>
          {editing ? (
            <TextInput
              style={styles.input}
              value={editEmail}
              onChangeText={setEditEmail}
              placeholder="Email"
              keyboardType="email-address"
              autoCapitalize="none"
            />
          ) : (
            <Text style={styles.value}>{profile?.email || user?.email || '-'}</Text>
          )}

          <Text style={styles.label}>Address</Text>
          {editing ? (
            <TextInput
              style={styles.input}
              value={editAddress}
              onChangeText={setEditAddress}
              placeholder="Address"
            />
          ) : (
            <Text style={styles.value}>{profile?.address || '-'}</Text>
          )}

          <Text style={styles.label}>About You</Text>
          {editing ? (
            <TextInput
              style={[styles.input, { minHeight: 60 }]}
              value={editAbout}
              onChangeText={setEditAbout}
              placeholder="Tell us about yourself"
              multiline
            />
          ) : (
            <Text style={styles.value}>{profile?.about || '-'}</Text>
          )}
        </View>

        {editing ? (
          <TouchableOpacity style={styles.saveButton} onPress={handleSave} disabled={loading || uploading}>
            <Text style={styles.saveButtonText}>{loading ? 'Saving...' : 'Save'}</Text>
          </TouchableOpacity>
        ) : (
          <TouchableOpacity style={styles.editButton} onPress={handleEdit}>
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity style={styles.logoutButton} onPress={handleLogout}>
          <Text style={styles.logoutButtonText}>Log Out</Text>
        </TouchableOpacity>
      </View>

      {/* Upload Your Memory Now Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Upload Your Memory Now</Text>
        <TouchableOpacity style={styles.imagePicker} onPress={pickMemoryImage}>
          {memoryImage ? (
            <Image source={{ uri: memoryImage }} style={styles.previewImage} />
          ) : (
            <Text style={{ color: '#888' }}>Tap to select an image</Text>
          )}
        </TouchableOpacity>
        <TextInput
          style={styles.input}
          placeholder="Destination Name"
          value={memoryDestination}
          onChangeText={setMemoryDestination}
          placeholderTextColor="#A5D6A7"
        />
        <TouchableOpacity style={styles.dateInput} onPress={() => setShowDatePicker(true)}>
          <Text style={{ color: '#222' }}>
            {memoryDate ? memoryDate.toLocaleDateString() : 'Select Date'}
          </Text>
        </TouchableOpacity>
        {showDatePicker && (
          <DateTimePicker
            value={memoryDate}
            mode="date"
            display={Platform.OS === 'ios' ? 'spinner' : 'default'}
            onChange={(_, selectedDate) => {
              setShowDatePicker(false);
              if (selectedDate) setMemoryDate(selectedDate);
            }}
          />
        )}
        <TouchableOpacity style={styles.uploadButton} onPress={uploadMemory}>
          <Text style={styles.uploadButtonText}>Upload Memory</Text>
        </TouchableOpacity>
      </View>

      {/* Memories Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Your Memories</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {memories.length === 0 && (
            <Text style={{ color: '#888', textAlign: 'center', marginVertical: 16 }}>
              No memories uploaded yet.
            </Text>
          )}
          {memories.map((mem, idx) => (
            <View key={idx} style={styles.memoryCard}>
              {mem.image && (
                <Image source={{ uri: mem.image }} style={styles.memoryImage} />
              )}
              <View style={{ flex: 1, marginLeft: 12 }}>
                <Text style={styles.memoryDestination}>{mem.destination}</Text>
                <Text style={styles.memoryDate}>{mem.date}</Text>
              </View>
            </View>
          ))}
        </ScrollView>
      </View>
    </ScrollView>
  );
}

const AVATAR_SIZE = 100;

const styles = StyleSheet.create({
  container: { flex: 1, padding: 24, backgroundColor: '#fff' },
  avatarBox: { alignItems: 'center', marginBottom: 10 },
  avatar: {
    width: AVATAR_SIZE,
    height: AVATAR_SIZE,
    borderRadius: AVATAR_SIZE / 2,
    borderWidth: 3,
    borderColor: GREEN,
    backgroundColor: LIGHT_GREEN,
  },
  editPhotoBadge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    backgroundColor: GREEN,
    borderRadius: 12,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  title: { fontSize: 24, fontWeight: 'bold', textAlign: 'center', marginBottom: 20, color: GREEN },
  infoBox: { marginBottom: 40 },
  label: { fontSize: 16, fontWeight: '500', marginTop: 12, color: GREEN },
  value: { fontSize: 16, color: '#333', marginTop: 2 },
  input: {
    backgroundColor: LIGHT_GREEN,
    borderRadius: 10,
    padding: 10,
    borderWidth: 1,
    borderColor: '#A5D6A7',
    fontSize: 16,
    marginTop: 2,
    marginBottom: 8,
  },
  editButton: {
    backgroundColor: GREEN,
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 10,
  },
  editButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  saveButton: {
    backgroundColor: '#FFA726',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 10,
  },
  saveButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  logoutButton: {
    backgroundColor: '#E53935',
    padding: 14,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 10,
  },
  logoutButtonText: { color: '#fff', fontWeight: 'bold', fontSize: 16 },
  section: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 18,
    marginHorizontal: 18,
    marginTop: 18,
    shadowColor: '#34A853',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#34A853',
    marginBottom: 14,
    textAlign: 'center',
  },
  imagePicker: {
    height: 140,
    borderRadius: 12,
    backgroundColor: '#E8F5E9',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
    overflow: 'hidden',
  },
  previewImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  dateInput: {
    borderWidth: 1,
    borderColor: '#34A853',
    borderRadius: 10,
    padding: 10,
    marginBottom: 14,
    backgroundColor: '#F6FFF7',
    alignItems: 'center',
  },
  uploadButton: {
    backgroundColor: '#34A853',
    borderRadius: 20,
    padding: 12,
    alignItems: 'center',
    marginTop: 4,
  },
  uploadButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  memoryCard: {
    width: 180,
    backgroundColor: '#E8F5E9',
    borderRadius: 12,
    padding: 10,
    marginRight: 12,
    flexDirection: 'column',
    alignItems: 'center',
  },
  memoryImage: {
    width: 120,
    height: 90,
    borderRadius: 10,
    backgroundColor: '#ccc',
    marginBottom: 8,
  },
  memoryDestination: {
    fontWeight: 'bold',
    fontSize: 16,
    color: '#222',
    textAlign: 'center',
  },
  memoryDate: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
});
