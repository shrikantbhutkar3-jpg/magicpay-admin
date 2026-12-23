// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyDj3abLAFOUKtuHFfS8jMQkfAjIdQ0XrZ8",
  authDomain: "magicpay-app-c5f75.firebaseapp.com",
  projectId: "magicpay-app-c5f75",
  storageBucket: "magicpay-app-c5f75.firebasestorage.app",
  messagingSenderId: "1015273621254",
  appId: "1:1015273621254:web:13a49110c9ddd855030087",
  measurementId: "G-1X5P865K03"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);
