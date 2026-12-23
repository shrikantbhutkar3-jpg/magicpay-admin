import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getAuth } from "firebase/auth";
import { getFirestore } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDj3abLAFOUKtuHFfS8jMQkfAjIdQ0XrZ8",
  authDomain: "magicpay-app-c5f75.firebaseapp.com",
  projectId: "magicpay-app-c5f75",
  storageBucket: "magicpay-app-c5f75.firebasestorage.app",
  messagingSenderId: "1015273621254",
  appId: "1:1015273621254:web:13a49110c9ddd855030087",
  measurementId: "G-1X5P865K03"
};

const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);

export const auth = getAuth(app);
export const db = getFirestore(app);
export { app, analytics };
