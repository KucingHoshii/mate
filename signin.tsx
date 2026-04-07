import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { router, Link } from 'expo-router';
import { getDatabase, ref, set, get } from 'firebase/database';

export default function SignInScreen() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSignIn = async () => {
    setLoading(true);
    try {
      // login should return the user object (with uid, email, etc.)
      const user = await login(email, password);

      // Store user info in Realtime Database
      if (user && user.uid) {
        const db = getDatabase();
        const profileRef = ref(db, `users/${user.uid}/profile`);
        const snapshot = await get(profileRef);
        if (!snapshot.exists()) {
          // Only create the profile if it doesn't exist
          await set(profileRef, {
            
            email: user.email,
            uid: user.uid,
            // ...other default fields
          });
        }
      }

      // Navigate to index.tsx (home)
      router.replace('/(tabs)');
    } catch (e) {
      // Firebase error codes for wrong password or user not found
      let message = 'Login failed. Please try again.';
      if (e.code === 'auth/wrong-password') {
        message = 'Incorrect password. Please try again.';
      } else if (e.code === 'auth/user-not-found') {
        message = 'No user found with this email.';
      } else if (e.code === 'auth/invalid-email') {
        message = 'Invalid email address.';
      }
      Alert.alert('Login Failed', message);
    }
    setLoading(false);
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Sign In</Text>
      <TextInput
        style={styles.input}
        placeholder="Email"
        autoCapitalize="none"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
      />
      <TextInput
        style={styles.input}
        placeholder="Password"
        secureTextEntry
        value={password}
        onChangeText={setPassword}
      />
      <TouchableOpacity
        style={styles.button}
        onPress={handleSignIn}
        disabled={loading}
      >
        {loading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.buttonText}>Sign In</Text>
        )}
      </TouchableOpacity>

      <Link href="/register">
        <Text style={{ color: '#34A853', textAlign: 'center', marginTop: 16 }}>
          First time here? Register now →
        </Text>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: '#fff',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#34A853',
    alignSelf: 'center',
    marginBottom: 24,
  },
  input: {
    backgroundColor: '#F6FFF7',
    borderRadius: 10,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#A5D6A7',
    fontSize: 16,
  },
  button: {
    backgroundColor: '#34A853',
    borderRadius: 10,
    padding: 16,
    alignItems: 'center',
    marginTop: 10,
  },
  buttonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
});
