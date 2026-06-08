import React, { useEffect, useMemo, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addDoc,
  arrayRemove,
  arrayUnion,
  collection,
  deleteDoc,
  doc,
  getDocs,
  increment,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc
} from "firebase/firestore";
import { customerDb, firebaseReady } from "./firebase.js";
import {
  ICT_CATEGORIES,
  formatMoney,
  matchesProduct,
  mergeCatalogAndInventory,
  sortProducts
} from "./firebase/catalog.js";
import {
  SafeAreaView,
  ScrollView,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Image,
  Alert,
  useWindowDimensions
} from "react-native";

const SESSION_KEY = "ict-mobile-session";
const ACCOUNTS_KEY = "ict-mobile-accounts";

export default function App() {
  const { width: viewportWidth } = useWindowDimensions();
  const paymentLogos = {
    "M-Pesa": require("./logos/mpesa.png"),
    "EcoCash": require("./logos/Ecocash-Logo.png"),
    "Bank Card": require("./logos/bank.png")
  };
  const [screen, setScreen] = useState("login");
  const [user, setUser] = useState(null);
  const [accounts, setAccounts] = useState([]);
  const [loginData, setLoginData] = useState({ firstName: "", secondName: "", email: "", password: "", confirmPassword: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [authMessage, setAuthMessage] = useState("");
  const [authMessageType, setAuthMessageType] = useState("error");
  const [catalog, setCatalog] = useState([]);
  const [productRatings, setProductRatings] = useState({});
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);
  const [filters, setFilters] = useState({
    search: "",
    category: "all",
    brand: "all",
    availability: "all",
    condition: "all",
    priceMin: "",
    priceMax: "",
    sort: "newest"
  });
  const [deliveryForm, setDeliveryForm] = useState({
    fullName: "",
    phone: "",
    district: "Maseru",
    town: "",
    address: "",
    deliveryOption: "Delivery",
    pickupPoint: "Maseru Mall",
    paymentMethod: "M-Pesa",
    paymentAmount: "",
    paymentMerchant: `Datamak Technologies (${String(Math.floor(Math.random() * 900000) + 100000)})`,
    paymentTransactionId: "",
    bankCardNumber: "",
    bankCvv: ""
  });
  const [statusMessage, setStatusMessage] = useState("Ready");
  const [checkoutErrors, setCheckoutErrors] = useState([]);
  const [checkoutFieldErrors, setCheckoutFieldErrors] = useState({});
  const [tickets, setTickets] = useState([]);
  const [queryDraft, setQueryDraft] = useState({
    requestType: "Complaint",
    contacts: "",
    anonymous: false,
    message: ""
  });
  const [queryStatus, setQueryStatus] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      await loadStorageSession();
      // Sync from Firebase on startup
      const firebaseAccounts = await syncAccountsFromFirebase();
      if (firebaseAccounts.length > 0) {
        const localRaw = await AsyncStorage.getItem(ACCOUNTS_KEY);
        const localAccounts = localRaw ? JSON.parse(localRaw) : [];
        const merged = [...localAccounts];
        firebaseAccounts.forEach((fbAccount) => {
          if (!merged.some((item) => item.email === fbAccount.email)) {
            merged.push(fbAccount);
          }
        });
        setAccounts(merged);
        await AsyncStorage.setItem(ACCOUNTS_KEY, JSON.stringify(merged));
      }
      setLoading(false);
    })();
  }, []);

  useEffect(() => {
    if (user) {
      loadFirebaseData();
    }
  }, [user]);

  useEffect(() => {
    if (!user || !firebaseReady) return undefined;
    return onSnapshot(collection(customerDb, "productRatings"), (snapshot) => {
      setProductRatings(
        Object.fromEntries(snapshot.docs.map((ratingDoc) => {
          const rating = ratingDoc.data();
          return [
            rating.productId || rating.id || ratingDoc.id,
            {
              loveCount: Number(rating.loveCount || 0),
              likedBy: Array.isArray(rating.likedBy) ? rating.likedBy : []
            }
          ];
        }))
      );
    }, (error) => {
      console.error(error);
      setStatusMessage("Live love counts could not be synced.");
    });
  }, [user]);

  const customerName = useMemo(() => {
    if (!user) return "Customer";
    return [user.firstName, user.secondName].filter(Boolean).join(" ") || user.name || "Customer";
  }, [user]);

  const catalogWithRatings = useMemo(() => {
    return catalog.map((product) => {
      const key = product.productId || product.sku || product.id;
      const rating = productRatings[key] || {};
      return {
        ...product,
        loveCount: Number(rating.loveCount ?? product.loveCount ?? product.likes ?? 0),
        likedBy: Array.isArray(rating.likedBy) ? rating.likedBy : []
      };
    });
  }, [catalog, productRatings]);

  const sortedCatalog = useMemo(() => {
    return sortProducts(catalogWithRatings.filter((product) => matchesProduct(product, filters)), filters.sort);
  }, [catalogWithRatings, filters]);

  const filteredBrands = useMemo(() => {
    const brands = [...new Set(catalog.map((product) => product.brand).filter(Boolean))].sort();
    return brands;
  }, [catalog]);

  const productColumns = viewportWidth >= 1500 ? 5 : viewportWidth >= 1120 ? 4 : viewportWidth >= 820 ? 3 : 2;
  const productCardWidth = `${(100 - (productColumns - 1) * 2) / productColumns}%`;
  const productImageSize = productColumns >= 3 ? 188 : 126;

  async function loadStorageSession() {
    try {
      const rawSession = await AsyncStorage.getItem(SESSION_KEY);
      const rawAccounts = await AsyncStorage.getItem(ACCOUNTS_KEY);
      if (rawAccounts) {
        setAccounts(JSON.parse(rawAccounts));
      }
      if (rawSession) {
        setUser(JSON.parse(rawSession));
        setScreen("products");
      } else {
        setScreen("login");
      }
    } catch (error) {
      console.error(error);
      setScreen("login");
    }
  }

  async function syncAccountsFromFirebase() {
    if (!firebaseReady) return [];
    try {
      const snapshot = await getDocs(collection(customerDb, "customerProfiles"));
      const firebaseAccounts = snapshot.docs
        .map((doc) => ({ ...doc.data(), docId: doc.id }))
        .filter((item) => item.email && item.password);
      return firebaseAccounts;
    } catch (error) {
      console.error("Firebase sync error:", error);
      return [];
    }
  }

  function setLoginField(name, value) {
    setLoginData((current) => ({ ...current, [name]: value }));
  }

  const plainTextPattern = /^[A-Za-z0-9 ]+$/;
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  const phonePattern = /^\d{7,15}$/;
  const moneyPattern = /^\d+(\.\d{1,2})?$/;
  const wholeNumberPattern = /^\d+$/;

  function cleanText(value) {
    return String(value || "").trim().replace(/\s+/g, " ");
  }

  function digitsOnly(value) {
    return String(value || "").replace(/\D/g, "");
  }

  function validatePlainText(label, value, { required = true, max = 80 } = {}) {
    const text = cleanText(value);
    if (!text) return required ? `${label} is required.` : "";
    if (!plainTextPattern.test(text)) return `${label} must contain only letters, numbers, and spaces.`;
    if (text.length > max) return `${label} must be ${max} characters or fewer.`;
    return "";
  }

  function validatePassword(password) {
    if (!password) return "Password is required.";
    if (password.length < 8) return "Password must be at least 8 characters.";
    if (password.length > 16) return "Password must not exceed 16 characters.";
    if (!/[A-Z]/.test(password)) return "Password must contain at least one uppercase letter.";
    if (!/[a-z]/.test(password)) return "Password must contain at least one lowercase letter.";
    if (!/\d/.test(password)) return "Password must contain at least one number.";
    if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>?]/.test(password)) return "Password must contain at least one special character (!@#$%^&*...).";
    return "";
  }

  function validateAccount(value) {
    const firstNameError = validatePlainText("First name", value.firstName, { max: 30 });
    if (firstNameError) return firstNameError;
    const secondNameError = validatePlainText("Second name", value.secondName, { max: 30 });
    if (secondNameError) return secondNameError;
    if (!value.email) return "Email address is required.";
    if (!emailPattern.test(value.email)) return "Email address must be valid, for example customer@example.com.";
    const passwordError = validatePassword(value.password);
    if (passwordError) return passwordError;
    return "";
  }

  function validateAccountWithConfirm(value) {
    const baseError = validateAccount(value);
    if (baseError) return baseError;
    if (!value.confirmPassword) return "Confirm password is required.";
    if (value.password !== value.confirmPassword) return "Passwords do not match.";
    return "";
  }

  async function register() {
    const value = {
      firstName: cleanText(loginData.firstName),
      secondName: cleanText(loginData.secondName),
      email: cleanText(loginData.email).toLowerCase(),
      password: String(loginData.password || ""),
      confirmPassword: String(loginData.confirmPassword || "")
    };
    const error = validateAccountWithConfirm(value);
    if (error) {
      setAuthMessage(error);
      return;
    }
    if (accounts.some((account) => account.email === value.email.toLowerCase())) {
      setAuthMessage("Registration unsuccessful: email already exists.");
      return;
    }
    const account = {
      ...value,
      email: value.email.toLowerCase(),
      id: `customer-${value.email.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`
    };
    try {
      if (firebaseReady) {
        await addDoc(collection(customerDb, "customerProfiles"), {
          id: account.id,
          firstName: account.firstName,
          secondName: account.secondName,
          name: `${account.firstName} ${account.secondName}`,
          email: account.email,
          password: account.password,
          accountType: "Retail Customer",
          source: "mobile-app",
          role: "customer",
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
      }
    } catch (error) {
      console.error(error);
      setAuthMessage("Registration saved locally. Firebase profile could not be recorded right now.");
      setAuthMessageType("warning");
    }
    const nextAccounts = [...accounts, account];
    await AsyncStorage.setItem(ACCOUNTS_KEY, JSON.stringify(nextAccounts));
    setAccounts(nextAccounts);
    setAuthMessage("Registration successful. Please log in.");
    setAuthMessageType("success");
    setScreen("login");
    setLoginData({ firstName: "", secondName: "", email: "", password: "", confirmPassword: "" });
    setShowPassword(false);
    setShowConfirmPassword(false);
  }

  async function login() {
    const email = cleanText(loginData.email).toLowerCase();
    const password = String(loginData.password || "");
    
    if (!email) {
      setAuthMessage("Email is required.");
      return;
    }
    if (!emailPattern.test(email)) {
      setAuthMessage("Email address must be valid, for example customer@example.com.");
      return;
    }
    if (!password) {
      setAuthMessage("Password is required.");
      return;
    }

    // Sync accounts from Firebase
    const firebaseAccounts = await syncAccountsFromFirebase();
    const localAccounts = accounts;
    
    // Merge accounts (Firebase + Local)
    const mergedAccounts = [...localAccounts];
    firebaseAccounts.forEach((fbAccount) => {
      if (!mergedAccounts.some((item) => item.email === fbAccount.email)) {
        mergedAccounts.push(fbAccount);
      }
    });
    
    // Update state with merged accounts
    if (firebaseAccounts.length > 0) {
      setAccounts(mergedAccounts);
      await AsyncStorage.setItem(ACCOUNTS_KEY, JSON.stringify(mergedAccounts));
    }

    const existing = mergedAccounts.find(
      (item) => item.email === email && item.password === password
    );
    if (!existing) {
      setAuthMessage("Login unsuccessful: email and password do not match a registered customer.");
      return;
    }
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(existing));
    setUser(existing);
    setLoginData({ firstName: "", secondName: "", email: "", password: "", confirmPassword: "" });
    setShowPassword(false);
    setShowConfirmPassword(false);
    setScreen("products");
    setAuthMessage("");
    setAuthMessageType("error");
  }

  function logout() {
    AsyncStorage.removeItem(SESSION_KEY).catch(() => undefined);
    setUser(null);
    setScreen("login");
  }

  async function readRows(name) {
    const snapshot = await getDocs(collection(customerDb, name));
    return snapshot.docs.map((item) => {
      const data = item.data();
      return { ...data, docId: item.id, id: data.id || item.id };
    });
  }

  async function loadFirebaseData() {
    if (!firebaseReady) return;
    try {
      const [loadedProducts, loadedInventory, loadedRatings, loadedCart, loadedOrders, loadedOrderItems, loadedTickets] = await Promise.all([
        readRows("catalogProducts"),
        readRows("inventoryItems"),
        readRows("productRatings"),
        readRows("cartItems"),
        readRows("orders"),
        readRows("orderItems"),
        readRows("tickets")
      ]);

      const nextCatalog = mergeCatalogAndInventory(loadedProducts, loadedInventory);
      if (nextCatalog.length) {
        setCatalog(nextCatalog);
      }
      setProductRatings(
        Object.fromEntries(loadedRatings.map((rating) => [
          rating.productId || rating.id || rating.docId,
          {
            loveCount: Number(rating.loveCount || 0),
            likedBy: Array.isArray(rating.likedBy) ? rating.likedBy : []
          }
        ]))
      );
      if (loadedCart.length) setCart(loadedCart.filter((item) => item.customerId === user.id));
      if (loadedOrders.length) {
        setOrders(
          loadedOrders
            .filter((order) => !order.customerId || order.customerId === user.id)
            .map((order) => ({
              ...order,
              total: Math.round(Number(order.total || 0)),
              amountPaid: Math.round(Number(order.amountPaid || 0)),
              items: order.items || loadedOrderItems.filter((item) => item.orderId === order.id || item.orderDocId === order.docId)
            }))
        );
      }
      setTickets(loadedTickets.filter((ticket) => !ticket.customerId || ticket.customerId === user.id));
    } catch (error) {
      console.error(error);
    }
  }

  function cartTotal() {
    return cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 1), 0);
  }

  async function addToCart(product) {
    let existing = cart.find((item) => item.sku === product.sku);
    if (existing) {
      await updateCartQty(existing, Math.round(Number(existing.qty || 1)) + 1);
      setStatusMessage(`${product.name} qty updated`);
      setScreen("cart");
      return;
    }
    const item = {
      customerId: user.id,
      sku: product.sku,
      productId: product.productId || product.id,
      name: product.name,
      qty: 1,
      price: Number(product.price || 0),
      imageUrl: product.imageUrl
    };
    try {
      if (firebaseReady) {
        const ref = await addDoc(collection(customerDb, "cartItems"), {
          ...item,
          createdAt: serverTimestamp()
        });
        item.docId = ref.id;
      }
    } catch (error) {
      console.error(error);
      setStatusMessage(`${product.name} added. Confirm order to save it.`);
    }
    setCart((current) => [...current, item]);
    if (item.docId || !firebaseReady) setStatusMessage(`${product.name} added`);
    setScreen("cart");
  }

  async function submitTicket() {
    const message = cleanText(queryDraft.message);
    const contacts = cleanText(queryDraft.contacts);
    const messageError = validatePlainText("Message", message, { max: 300 });
    if (messageError) {
      setQueryStatus(messageError);
      return;
    }
    if (!queryDraft.anonymous && contacts && !phonePattern.test(contacts) && !emailPattern.test(contacts)) {
      setQueryStatus("Contact must be a valid phone or email address, or submit anonymously.");
      return;
    }

    const ticket = {
      id: `TCK-${Date.now().toString().slice(-5)}`,
      customerId: user.id,
      customer: customerName,
      customerName,
      contacts: queryDraft.anonymous ? "" : contacts,
      anonymous: queryDraft.anonymous,
      requestType: queryDraft.requestType,
      message,
      status: "Submitted",
      response: "",
      createdAt: new Date().toISOString()
    };

    try {
      if (firebaseReady) {
        const ref = await addDoc(collection(customerDb, "tickets"), {
          ...ticket,
          createdAt: serverTimestamp()
        });
        ticket.docId = ref.id;
      }
      setTickets((current) => [ticket, ...current]);
      setQueryDraft({ requestType: "Complaint", contacts: "", anonymous: false, message: "" });
      setQueryStatus("Query submitted successfully.");
    } catch (error) {
      console.error(error);
      setQueryStatus("Could not submit query. Please try again.");
    }
  }

  function productRating(product) {
    const key = product.productId || product.sku || product.id;
    return productRatings[key] || {
      loveCount: Number(product.loveCount || product.likes || 0),
      likedBy: []
    };
  }

  async function toggleLove(product) {
    const key = product.productId || product.sku || product.id;
    if (!key || !user?.id) return;

    const current = productRating(product);
    const likedBy = current.likedBy || [];
    const isLiked = likedBy.includes(user.id);
    const nextLikedBy = isLiked ? likedBy.filter((id) => id !== user.id) : [...likedBy, user.id];
    const delta = isLiked ? -1 : 1;
    const nextCount = Math.max(Number(current.loveCount || 0) + delta, 0);

    setProductRatings((ratings) => ({
      ...ratings,
      [key]: { loveCount: nextCount, likedBy: nextLikedBy }
    }));

    if (!firebaseReady) return;
    try {
      await setDoc(doc(customerDb, "productRatings", key), {
        id: key,
        productId: key,
        loveCount: increment(delta),
        likedBy: isLiked ? arrayRemove(user.id) : arrayUnion(user.id),
        updatedAt: serverTimestamp()
      }, { merge: true });
    } catch (error) {
      console.error(error);
      setProductRatings((ratings) => ({
        ...ratings,
        [key]: current
      }));
      setStatusMessage("Love rating could not be saved. Please try again.");
    }
  }

  async function updateCartQty(item, qty) {
    const nextQty = Math.max(1, Math.round(Number(qty) || 1));
    setCart((current) => current.map((entry) => (entry.sku === item.sku ? { ...entry, qty: nextQty } : entry)));
    try {
      if (firebaseReady && item.docId) {
        await updateDoc(doc(customerDb, "cartItems", item.docId), {
          qty: nextQty,
          updatedAt: serverTimestamp()
        });
      }
    } catch (error) {
      console.error(error);
      setStatusMessage("Quantity updated. Confirm order to save it.");
    }
  }

  async function removeCartItem(item) {
    setCart((current) => current.filter((entry) => entry.sku !== item.sku));
    try {
      if (firebaseReady && item.docId) {
        await deleteDoc(doc(customerDb, "cartItems", item.docId));
      }
    } catch (error) {
      console.error(error);
    }
  }

  function checkoutDelivery() {
    return {
      fullName: cleanText(deliveryForm.fullName) || customerName,
      phone: digitsOnly(deliveryForm.phone),
      district: cleanText(deliveryForm.district) || "Maseru",
      town: cleanText(deliveryForm.town),
      address: cleanText(deliveryForm.address),
      deliveryOption: deliveryForm.deliveryOption,
      pickupPoint: cleanText(deliveryForm.pickupPoint),
      paymentMethod: deliveryForm.paymentMethod,
      paymentAmount: Number(deliveryForm.paymentAmount || 0),
      paymentAmountRaw: String(deliveryForm.paymentAmount || "").trim(),
      paymentMerchant: cleanText(deliveryForm.paymentMerchant),
      paymentTransactionId: String(deliveryForm.paymentTransactionId || "").trim(),
      bankCardNumber: String(deliveryForm.bankCardNumber || "").trim(),
      bankCvv: String(deliveryForm.bankCvv || "").trim()
    };
  }

  function handleDeliveryFieldChange(name, value) {
    setDeliveryForm((current) => {
      const next = { ...current, [name]: value };
      if (name === "deliveryOption" && value === "Pickup") {
        next.address = "";
      }
      if (name === "paymentMethod") {
        next.paymentTransactionId = "";
        next.bankCardNumber = "";
        next.bankCvv = "";
        // Auto-generate merchant code and name for M-Pesa and EcoCash
        if (value === "M-Pesa" || value === "EcoCash") {
          const randomCode = String(Math.floor(Math.random() * 900000) + 100000);
          next.paymentMerchant = `Datamak Technologies (${randomCode})`;
          next.paymentMerchantCode = randomCode;
        } else {
          next.paymentMerchant = "";
          next.paymentMerchantCode = "";
        }
      }
      return next;
    });
    setCheckoutErrors([]);
    setCheckoutFieldErrors({});
    setStatusMessage("Ready");
  }

  function handleFullNameChange(text) {
    const normalized = text.replace(/[^A-Za-z0-9 ]+/g, "");
    handleDeliveryFieldChange("fullName", normalized);
  }

  function handlePhoneChange(text) {
    handleDeliveryFieldChange("phone", digitsOnly(text));
  }

  function validateCheckout(delivery) {
    const errors = {};

    const fullNameText = cleanText(delivery.fullName || "");
    if (!fullNameText) {
      errors.fullName = "Full name is required.";
    } else if (!/^[A-Za-z0-9 ]+$/.test(fullNameText)) {
      errors.fullName = "Full name must contain only letters, numbers, and spaces.";
    } else if (fullNameText.length > 60) {
      errors.fullName = "Full name must be 60 characters or fewer.";
    }

    if (!delivery.phone) {
      errors.phone = "Phone number is required.";
    } else if (!phonePattern.test(delivery.phone)) {
      errors.phone = "Phone number must contain 7 to 15 digits only (no special characters).";
    }

    const districtText = cleanText(delivery.district || "");
    if (!districtText) {
      errors.district = "District is required.";
    } else if (!/^[A-Za-z0-9 ]+$/.test(districtText)) {
      errors.district = "District must contain only letters, numbers, and spaces.";
    } else if (districtText.length > 40) {
      errors.district = "District must be 40 characters or fewer.";
    }

    const townText = cleanText(delivery.town || "");
    if (townText && !/^[A-Za-z0-9 ]+$/.test(townText)) {
      errors.town = "Town must contain only letters, numbers, and spaces.";
    }
    if (townText && townText.length > 40) {
      errors.town = "Town must be 40 characters or fewer.";
    }

    if (delivery.deliveryOption === "Pickup") {
      const pickupText = cleanText(delivery.pickupPoint || "");
      if (!pickupText) {
        errors.pickupPoint = "Pickup point is required for pickup orders.";
      } else if (!/^[A-Za-z0-9 ]+$/.test(pickupText)) {
        errors.pickupPoint = "Pickup point must contain only letters, numbers, and spaces.";
      } else if (pickupText.length > 60) {
        errors.pickupPoint = "Pickup point must be 60 characters or fewer.";
      }
    } else {
      const addressText = cleanText(delivery.address || "");
      if (!addressText) {
        errors.address = "Address is required.";
      } else if (!/^[A-Za-z0-9 ]+$/.test(addressText)) {
        errors.address = "Address must contain only letters, numbers, and spaces.";
      } else if (addressText.length > 120) {
        errors.address = "Address must be 120 characters or fewer.";
      }
    }

    const paymentAmountRepr = String(delivery.paymentAmountRaw || "").trim();
    if (!paymentAmountRepr) {
      // Auto-populate with cart total for simulated payment
      delivery.paymentAmount = cartTotal();
      delivery.paymentAmountRaw = String(cartTotal());
    } else if (!moneyPattern.test(paymentAmountRepr)) {
      errors.paymentAmount = "Payment amount must be a number with up to 2 decimal places (e.g., 99.99).";
    } else if (Number(paymentAmountRepr) !== cartTotal()) {
      errors.paymentAmount = `Payment amount must equal the cart total of ${formatMoney(cartTotal())}.`;
    }

    if (delivery.paymentMethod === "Bank Card") {
      const cardNumber = String(delivery.bankCardNumber || "").replace(/\s+/g, "");
      if (!cardNumber) {
        errors.bankCardNumber = "Card number is required for Bank Card payments.";
      } else if (!/^\d{12,19}$/.test(cardNumber)) {
        errors.bankCardNumber = "Card number must contain 12 to 19 digits.";
      }
      if (!delivery.bankCvv) {
        errors.bankCvv = "CVV is required for Bank Card payments.";
      } else if (!/^\d{3,4}$/.test(delivery.bankCvv)) {
        errors.bankCvv = "CVV must be 3 or 4 digits.";
      }
    } else if (delivery.paymentMethod === "M-Pesa" || delivery.paymentMethod === "EcoCash") {
      // Merchant code is auto-generated, no validation needed
      if (!delivery.paymentMerchant) {
        errors.paymentMerchant = "Merchant code is required.";
      }
    } else {
      if (!delivery.paymentMerchant) {
        errors.paymentMerchant = "Merchant name is required for this payment method.";
      } else if (!/^[A-Za-z0-9 ]+$/.test(delivery.paymentMerchant)) {
        errors.paymentMerchant = "Merchant name must contain only letters, numbers, and spaces.";
      } else if (delivery.paymentMerchant.length > 60) {
        errors.paymentMerchant = "Merchant name must be 60 characters or fewer.";
      }
      if (!delivery.paymentTransactionId) {
        errors.paymentTransactionId = "Transaction ID is required for this payment method.";
      } else if (!/^[A-Za-z0-9-]+$/.test(delivery.paymentTransactionId)) {
        errors.paymentTransactionId = "Transaction ID must contain only letters, numbers, or hyphens.";
      }
    }

    return errors;
  }

  async function checkoutCart() {
    if (!cart.length) {
      setCheckoutErrors(["Your cart is empty."]);
      setStatusMessage("Cart empty");
      return;
    }
    const delivery = checkoutDelivery();
    const checkoutFieldErrors = validateCheckout(delivery);
    if (Object.keys(checkoutFieldErrors).length) {
      setCheckoutFieldErrors(checkoutFieldErrors);
      setCheckoutErrors(Object.values(checkoutFieldErrors));
      setStatusMessage("Order not completed.");
      return;
    }
    setCheckoutFieldErrors({});
    setCheckoutErrors([]);
    const order = {
      id: `ORD-${Date.now()}`,
      receiptNumber: `INV-${Date.now().toString().slice(-6)}`,
      customerId: user.id,
      customer: customerName,
      total: Math.round(cartTotal()),
      amountPaid: Math.round(delivery.paymentAmount),
      customerPhone: delivery.phone,
      customerLocation: `${delivery.town}, ${delivery.district}`,
      customerAddress: delivery.address,
      status: "Processing",
      paymentStatus: "Payment Successful",
      paymentMethod: delivery.paymentMethod,
      delivery,
      createdAt: new Date().toISOString(),
      items: cart.map((item) => ({
        productId: item.productId || item.sku,
        sku: item.sku || item.productId,
        name: item.name,
        qty: Math.round(Number(item.qty || 1)),
        price: Math.round(Number(item.price || 0))
      }))
    };
    setStatusMessage("Saving order...");
    try {
      if (!firebaseReady) {
        setStatusMessage("Firebase is not connected. Order saved locally only.");
        setOrders((current) => [order, ...current]);
        setCart([]);
        setScreen("orders");
        return;
      }
      if (firebaseReady) {
        const orderRef = await addDoc(collection(customerDb, "orders"), {
          ...order,
          createdAt: serverTimestamp()
        });
        await Promise.allSettled(
          order.items.map((item) =>
            addDoc(collection(customerDb, "orderItems"), {
              orderId: order.id,
              orderDocId: orderRef.id,
              customerId: order.customerId,
              productId: item.productId,
              sku: item.sku,
              name: item.name,
              qty: item.qty,
              price: item.price,
              createdAt: serverTimestamp()
            })
          )
        );
        await addDoc(collection(customerDb, "invoices"), {
          id: order.receiptNumber,
          orderId: order.id,
          customerId: order.customerId,
          amount: order.total,
          paymentMethod: order.paymentMethod,
          customerPhone: order.customerPhone,
          status: "Paid",
          createdAt: serverTimestamp()
        });
        await Promise.allSettled(
          cart.filter((item) => item.docId).map((item) => deleteDoc(doc(customerDb, "cartItems", item.docId)))
        );
      }
    } catch (error) {
      console.error("Checkout error:", error);
      setStatusMessage(`Order error: ${error.message || "Unknown error"}`);
      return;
    }
    setOrders((current) => [order, ...current]);
    setCart([]);
    setDeliveryForm({
      fullName: "",
      phone: "",
      district: "Maseru",
      town: "",
      address: "",
      deliveryOption: "Delivery",
      pickupPoint: "Maseru Mall",
      paymentMethod: "M-Pesa",
      paymentAmount: ""
    });
    setStatusMessage(`Order placed successfully: ${order.id}`);
    setScreen("orders");
  }

  function renderNavButton(name, label) {
    const icons = { products: "shopping-outline", cart: "cart-outline", orders: "archive-outline", queries: "message-text-outline" };
    const displayLabel = name === "cart" && cart.length ? `${label} (${cart.length})` : label;
    return (
      <TouchableOpacity key={name} style={[styles.tabButton, screen === name && styles.tabButtonActive]} onPress={() => setScreen(name)}>
        <MaterialCommunityIcons name={icons[name]} size={22} color={screen === name ? "#FFFFFF" : "#253858"} />
        <Text style={[styles.tabText, screen === name && styles.tabTextActive]}>{displayLabel}</Text>
      </TouchableOpacity>
    );
  }

  function clearFilters() {
    setFilters({
      search: "",
      category: "all",
      brand: "all",
      availability: "all",
      condition: "all",
      priceMin: "",
      priceMax: "",
      sort: "newest"
    });
  }

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <ActivityIndicator size="large" color="#2A71FF" />
      </SafeAreaView>
    );
  }

  if (screen === "login" || screen === "register") {
    const isRegister = screen === "register";
    return (
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.authContainer}>
          <Text style={styles.pageTitle}>{isRegister ? "Create account" : "Customer login"}</Text>
          {authMessage ? <Text style={[styles.messageText, authMessageType === "success" ? styles.successText : authMessageType === "warning" ? styles.warningText : styles.errorText]}>{authMessage}</Text> : null}
          {isRegister && (
            <>
              <Text style={styles.fieldLabel}>First name</Text>
              <TextInput style={styles.input} placeholder="Enter your first name" value={loginData.firstName} onChangeText={(text) => setLoginField("firstName", text)} />
              <Text style={styles.fieldLabel}>Second name</Text>
              <TextInput style={styles.input} placeholder="Enter your second name" value={loginData.secondName} onChangeText={(text) => setLoginField("secondName", text)} />
            </>
          )}
          <Text style={styles.fieldLabel}>Email</Text>
          <TextInput style={styles.input} placeholder="your.email@example.com" keyboardType="email-address" autoCapitalize="none" value={loginData.email} onChangeText={(text) => setLoginField("email", text)} />
          <Text style={styles.fieldLabel}>Password</Text>
          <View style={styles.passwordContainer}>
            <TextInput style={styles.passwordInput} placeholder="Enter your password" secureTextEntry={!showPassword} value={loginData.password} onChangeText={(text) => setLoginField("password", text)} />
            <TouchableOpacity style={styles.eyeButton} onPress={() => setShowPassword(!showPassword)}>
              <MaterialCommunityIcons name={showPassword ? "eye" : "eye-off"} size={20} color="#64748B" />
            </TouchableOpacity>
          </View>
          {isRegister && (
            <>
              <Text style={styles.fieldLabel}>Confirm password</Text>
              <View style={styles.passwordContainer}>
                <TextInput style={styles.passwordInput} placeholder="Re-enter your password" secureTextEntry={!showConfirmPassword} value={loginData.confirmPassword} onChangeText={(text) => setLoginField("confirmPassword", text)} />
                <TouchableOpacity style={styles.eyeButton} onPress={() => setShowConfirmPassword(!showConfirmPassword)}>
                  <MaterialCommunityIcons name={showConfirmPassword ? "eye" : "eye-off"} size={20} color="#64748B" />
                </TouchableOpacity>
              </View>
            </>
          )}
          <TouchableOpacity style={styles.primaryButton} onPress={isRegister ? register : login}>
            <Text style={styles.primaryText}>{isRegister ? "Register" : "Enter"}</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.ghostButton} onPress={() => { setScreen(isRegister ? "login" : "register"); setAuthMessage(""); setAuthMessageType("error"); setShowPassword(false); setShowConfirmPassword(false); }}>
            <Text style={styles.ghostText}>{isRegister ? "Already have account? Login" : "Create account"}</Text>
          </TouchableOpacity>
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View style={styles.headerTitleRow}>
          <View style={styles.brandTile}>
            <Text style={styles.brandMark}>DT</Text>
          </View>
          <View>
            <Text style={styles.subtitle}>Customer App</Text>
            <Text style={styles.title}>{screen === "products" ? "Products" : screen === "queries" ? "Customer Queries" : screen.charAt(0).toUpperCase() + screen.slice(1)}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.logoutButton} onPress={logout}>
          <MaterialCommunityIcons name="logout" size={18} color="#05746F" />
        </TouchableOpacity>
      </View>
      <ScrollView contentContainerStyle={styles.content}>
        {screen === "products" && (
          <>
            <View style={styles.mobileHero}>
              <View>
                <Text style={styles.mobileEyebrow}>Datamak Technologies</Text>
                <Text style={styles.mobileHeroTitle}>Shop ICT gear</Text>
              </View>
              <View style={styles.heroMetric}>
                <Text style={styles.heroMetricValue}>{sortedCatalog.length}</Text>
                <Text style={styles.heroMetricLabel}>items</Text>
              </View>
            </View>

            <View style={styles.searchField}>
              <MaterialCommunityIcons name="magnify" size={21} color="#53627B" />
              <Text style={{fontSize: 12, color: "#5F6F8A", position: "absolute", left: 35, top: -18, fontWeight: "700"}}>Search</Text>
              <TextInput style={styles.searchInput} placeholder="Search products" value={filters.search} onChangeText={(text) => setFilters((f) => ({ ...f, search: text }))} />
            </View>

            <View style={styles.filterPanel}>
              <View style={styles.filterHeader}>
                <Text style={styles.filterPanelTitle}>Categories</Text>
                <TouchableOpacity style={styles.clearFilterButton} onPress={clearFilters}>
                  <MaterialCommunityIcons name="refresh" size={15} color="#05746F" />
                  <Text style={styles.clearFilterText}>Clear</Text>
                </TouchableOpacity>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroller}>
                {["all", ...ICT_CATEGORIES].map((category) => (
                  <TouchableOpacity key={category} style={[styles.chip, filters.category === category && styles.chipActive]} onPress={() => setFilters((f) => ({ ...f, category }))}>
                    <Text style={[styles.chipText, filters.category === category && styles.chipTextActive]}>{category === "all" ? "All" : category}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <Text style={styles.filterLabel}>Brands</Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroller}>
                {["all", ...filteredBrands].map((brand) => (
                  <TouchableOpacity key={brand} style={[styles.chip, filters.brand === brand && styles.chipActive]} onPress={() => setFilters((f) => ({ ...f, brand }))}>
                    <Text style={[styles.chipText, filters.brand === brand && styles.chipTextActive]}>{brand === "all" ? "All brands" : brand}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>

              <View style={styles.compactFilterGrid}>
                <View style={styles.compactFilterBlock}>
                  <Text style={styles.filterLabel}>Availability</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroller}>
                    {[["all", "Any"], ["Available", "Available"], ["Out of stock", "Out"]].map(([value, label]) => (
                      <TouchableOpacity key={value} style={[styles.chip, filters.availability === value && styles.chipActive]} onPress={() => setFilters((f) => ({ ...f, availability: value }))}>
                        <Text style={[styles.chipText, filters.availability === value && styles.chipTextActive]}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
                <View style={styles.compactFilterBlock}>
                  <Text style={styles.filterLabel}>Condition</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroller}>
                    {[["all", "All"], ["New", "New"], ["Used", "Used"]].map(([value, label]) => (
                      <TouchableOpacity key={value} style={[styles.chip, filters.condition === value && styles.chipActive]} onPress={() => setFilters((f) => ({ ...f, condition: value }))}>
                        <Text style={[styles.chipText, filters.condition === value && styles.chipTextActive]}>{label}</Text>
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                </View>
              </View>

              <Text style={styles.filterLabel}>Price range</Text>
              <Text style={styles.filterLabel}>Price range</Text>
              <View style={styles.priceRow}>
                <TextInput style={[styles.input, styles.priceInput]} placeholder="Min" keyboardType="numeric" value={filters.priceMin} onChangeText={(text) => setFilters((f) => ({ ...f, priceMin: text }))} />
                <TextInput style={[styles.input, styles.priceInput]} placeholder="Max" keyboardType="numeric" value={filters.priceMax} onChangeText={(text) => setFilters((f) => ({ ...f, priceMax: text }))} />
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipScroller}>
                {[["newest", "Newest"], ["lowest", "Lowest"], ["highest", "Highest"], ["popularity", "Popular"]].map(([value, label]) => (
                  <TouchableOpacity key={value} style={[styles.chip, filters.sort === value && styles.chipActive]} onPress={() => setFilters((f) => ({ ...f, sort: value }))}>
                    <Text style={[styles.chipText, filters.sort === value && styles.chipTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            <View style={styles.sectionHeader}>
              <Text style={styles.sectionTitleDark}>Products</Text>
              <Text style={styles.sectionMeta}>{sortedCatalog.length} found</Text>
            </View>

            <View style={styles.productGrid}>
              {sortedCatalog.map((product, idx) => {
                const isLastInRow = (idx + 1) % productColumns === 0;
                return (
                  <View
                    key={product.id || product.sku}
                    style={[styles.productCard, { width: productCardWidth, marginRight: isLastInRow ? 0 : "2%" }]}
                  >
                    <TouchableOpacity style={[styles.favoriteButton, productRating(product).likedBy.includes(user.id) && styles.favoriteButtonActive]} onPress={() => toggleLove(product)}>
                      <MaterialCommunityIcons name={productRating(product).likedBy.includes(user.id) ? "heart" : "heart-outline"} size={18} color={productRating(product).likedBy.includes(user.id) ? "#FFFFFF" : "#253858"} />
                      <Text style={[styles.favoriteCount, productRating(product).likedBy.includes(user.id) && styles.favoriteCountActive]}>{productRating(product).loveCount}</Text>
                    </TouchableOpacity>
                    {product?.imageUrl || product?.photoUrl ? (
                      <Image
                        source={{ uri: product.imageUrl || product.photoUrl }}
                        style={[styles.productImage, { height: productImageSize }]}
                        resizeMode="contain"
                      />
                    ) : (
                      <View style={[styles.productImagePlaceholder, { height: productImageSize }]}>
                        <MaterialCommunityIcons name="laptop" size={34} color="#078F88" />
                      </View>
                    )}
                    <Text style={styles.cardTitle} numberOfLines={2}>{product.name}</Text>
                    <Text style={styles.cardMeta} numberOfLines={1}>{`${product.brand || "Brand"} / ${product.category || "Category"}`}</Text>
                    <Text style={styles.priceText}>{formatMoney(product.price)}</Text>
                    <View style={styles.availabilityBadge}>
                      <View style={[styles.statusDot, product.stock <= 0 && styles.statusDotWarn]} />
                      <Text style={[styles.availabilityText, product.stock <= 0 && styles.warnText]}>{product.stock > 0 ? "Available" : "Out"}</Text>
                    </View>
                    <View style={styles.row}>
                    <TouchableOpacity style={styles.outlineActionButton} onPress={() => Alert.alert(product.name, product.description || product.specs || "Product details")}>
                      <MaterialCommunityIcons name="information-outline" size={17} color="#05746F" />
                    </TouchableOpacity>
                      <TouchableOpacity style={[styles.actionButton, product.stock <= 0 && styles.disabledButton]} onPress={() => addToCart(product)} disabled={product.stock <= 0}>
                        <MaterialCommunityIcons name="cart-outline" size={17} color="#FFFFFF" />
                        <Text style={styles.actionText}>Cart</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })}
            </View>
          </>
        )}

        {screen === "cart" && (
          <View style={[styles.cartDashboard, viewportWidth >= 900 && styles.cartDashboardWide]}>
            <View style={[styles.checkoutPanel, viewportWidth >= 900 && styles.checkoutPanelWide]}>
              <View style={styles.panelTitleRow}>
                <View style={styles.panelIconTile}>
                  <MaterialCommunityIcons name="account-outline" size={26} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={styles.panelTitle}>Checkout</Text>
                  <Text style={styles.panelSubtitle}>Enter your details to continue</Text>
                </View>
              </View>

              <View style={styles.iconInput}>
                <MaterialCommunityIcons name="account-outline" size={20} color="#5F6F8A" />
                <TextInput style={[styles.iconTextInput, checkoutFieldErrors.fullName && styles.inputInvalid]} placeholder="Enter full name" value={deliveryForm.fullName} onChangeText={handleFullNameChange} />
              </View>
              <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Full name</Text>
              {checkoutFieldErrors.fullName ? (
                <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.fullName}</Text>
              ) : null}
              <View style={styles.iconInput}>
                <MaterialCommunityIcons name="phone-outline" size={20} color="#5F6F8A" />
                <TextInput style={[styles.iconTextInput, checkoutFieldErrors.phone && styles.inputInvalid]} placeholder="e.g. +263-123-456-789" keyboardType="phone-pad" value={deliveryForm.phone} onChangeText={handlePhoneChange} />
              </View>
              <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Phone number</Text>
              {checkoutFieldErrors.phone ? (
                <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.phone}</Text>
              ) : null}
              <View style={[styles.formSplitRow, viewportWidth < 640 && styles.formSplitColumn]}>
                <View style={[styles.iconInput, styles.formSplitInput]}>
                  <MaterialCommunityIcons name="office-building-outline" size={20} color="#5F6F8A" />
                  <TextInput style={[styles.iconTextInput, checkoutFieldErrors.district && styles.inputInvalid]} placeholder="e.g. Harare" value={deliveryForm.district} onChangeText={(text) => handleDeliveryFieldChange("district", text)} />
                </View>
                <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>District</Text>
                {checkoutFieldErrors.district ? (
                  <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.district}</Text>
                ) : null}
                <View style={[styles.iconInput, styles.formSplitInput]}>
                  <MaterialCommunityIcons name="map-marker-outline" size={20} color="#5F6F8A" />
                  <TextInput style={[styles.iconTextInput, checkoutFieldErrors.town && styles.inputInvalid]} placeholder="e.g. City Centre" value={deliveryForm.town} onChangeText={(text) => handleDeliveryFieldChange("town", text)} />
                </View>
                <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Town</Text>
                {checkoutFieldErrors.town ? (
                  <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.town}</Text>
                ) : null}
              </View>
              {deliveryForm.deliveryOption === "Delivery" && (
                <>
                  <View style={[styles.iconInput, styles.addressInput]}>
                    <MaterialCommunityIcons name="home-outline" size={20} color="#5F6F8A" />
                    <TextInput style={[styles.iconTextInput, styles.addressText]} placeholder="Street address, apartment, etc." multiline value={deliveryForm.address} onChangeText={(text) => handleDeliveryFieldChange("address", text)} />
                  </View>
                  <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Address</Text>
                </>
              )}
              {checkoutFieldErrors.address ? (
                <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.address}</Text>
              ) : null}
              <View style={styles.methodTitleRow}>
                <View style={styles.methodIconTile}>
                  <MaterialCommunityIcons name="truck-outline" size={22} color="#FFFFFF" />
                </View>
                <Text style={styles.methodTitle}>Delivery method</Text>
              </View>
              <View style={styles.segmentedControl}>
                {[["Delivery", "truck-outline"], ["Pickup", "archive-outline"]].map(([label, icon]) => (
                  <TouchableOpacity key={label} style={[styles.segmentOption, deliveryForm.deliveryOption === label && styles.segmentOptionActive]} onPress={() => handleDeliveryFieldChange("deliveryOption", label)}>
                    <MaterialCommunityIcons name={icon} size={18} color={deliveryForm.deliveryOption === label ? "#FFFFFF" : "#5F6F8A"} />
                    <Text style={[styles.segmentText, deliveryForm.deliveryOption === label && styles.segmentTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              <View style={styles.iconInput}>
                <MaterialCommunityIcons name="office-building-outline" size={20} color="#5F6F8A" />
                <TextInput style={[styles.iconTextInput, checkoutFieldErrors.pickupPoint && styles.inputInvalid]} placeholder="e.g. Maseru Mall" value={deliveryForm.pickupPoint} onChangeText={(text) => handleDeliveryFieldChange("pickupPoint", text)} />
              </View>
              <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Pickup point</Text>
              {checkoutFieldErrors.pickupPoint ? (
                <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.pickupPoint}</Text>
              ) : null}

              <View style={styles.methodTitleRow}>
                <View style={styles.methodIconTile}>
                  <MaterialCommunityIcons name="credit-card-outline" size={22} color="#FFFFFF" />
                </View>
                <Text style={styles.methodTitle}>Payment method</Text>
              </View>
              <View style={styles.paymentGrid}>
                {[
                  ["M-Pesa", "cellphone"],
                  ["EcoCash", "cellphone"],
                  ["Bank Card", "credit-card-outline"]
                ].map(([payment, icon]) => (
                  <TouchableOpacity key={payment} style={[styles.paymentOption, deliveryForm.paymentMethod === payment && styles.paymentOptionActive]} onPress={() => handleDeliveryFieldChange("paymentMethod", payment)}>
                    <View style={[styles.radioDot, deliveryForm.paymentMethod === payment && styles.radioDotActive]} />
                    <Image source={paymentLogos[payment]} style={styles.paymentLogo} />
                    <Text style={styles.paymentText}>{payment}</Text>
                  </TouchableOpacity>
                ))}
              </View>
              {deliveryForm.paymentMethod === "Bank Card" ? (
                <>
                  <View style={styles.iconInput}>
                    <MaterialCommunityIcons name="credit-card-outline" size={20} color="#5F6F8A" />
                    <TextInput style={[styles.iconTextInput, checkoutFieldErrors.bankCardNumber && styles.inputInvalid]} placeholder="1234 5678 9012 3456" keyboardType="numeric" value={deliveryForm.bankCardNumber} onChangeText={(text) => handleDeliveryFieldChange("bankCardNumber", text)} />
                  </View>
                  <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Card number</Text>
                  {checkoutFieldErrors.bankCardNumber ? (
                    <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.bankCardNumber}</Text>
                  ) : null}
                  <View style={styles.iconInput}>
                    <MaterialCommunityIcons name="lock-outline" size={20} color="#5F6F8A" />
                    <TextInput style={[styles.iconTextInput, checkoutFieldErrors.bankCvv && styles.inputInvalid]} placeholder="123" keyboardType="numeric" value={deliveryForm.bankCvv} onChangeText={(text) => handleDeliveryFieldChange("bankCvv", text)} />
                  </View>
                  <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>CVV (3 digits)</Text>
                  {checkoutFieldErrors.bankCvv ? (
                    <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.bankCvv}</Text>
                  ) : null}
                </>
              ) : (
                <>
                  {(deliveryForm.paymentMethod === "M-Pesa" || deliveryForm.paymentMethod === "EcoCash") ? (
                    <View style={styles.iconInput}>
                      <MaterialCommunityIcons name="storefront-outline" size={20} color="#5F6F8A" />
                      <Text style={styles.readOnlyMerchantText}>{deliveryForm.paymentMerchant}</Text>
                    </View>
                  ) : (
                    <View style={styles.iconInput}>
                      <MaterialCommunityIcons name="storefront-outline" size={20} color="#5F6F8A" />
                      <TextInput style={[styles.iconTextInput, checkoutFieldErrors.paymentMerchant && styles.inputInvalid]} placeholder="e.g. NetOne, Econet" value={deliveryForm.paymentMerchant} onChangeText={(text) => handleDeliveryFieldChange("paymentMerchant", text)} />
                    </View>
                  )}
                  <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Merchant name</Text>
                  {checkoutFieldErrors.paymentMerchant ? (
                    <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.paymentMerchant}</Text>
                  ) : null}
                  <View style={styles.iconInput}>
                    <MaterialCommunityIcons name="receipt-text-outline" size={20} color="#5F6F8A" />
                    <TextInput style={[styles.iconTextInput, checkoutFieldErrors.paymentTransactionId && styles.inputInvalid]} placeholder="e.g. TRX123456789" value={deliveryForm.paymentTransactionId} onChangeText={(text) => handleDeliveryFieldChange("paymentTransactionId", text)} />
                  </View>
                  <Text style={{color: "#5F6F8A", fontSize: 11, marginTop: -8, marginBottom: 8}}>Transaction ID</Text>
                  {checkoutFieldErrors.paymentTransactionId ? (
                    <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.paymentTransactionId}</Text>
                  ) : null}
                </>
              )}

              <View style={styles.amountRow}>
                <View>
                  <Text style={styles.amountLabel}>Amount to pay</Text>
                  <Text style={styles.amountValue}>{formatMoney(cartTotal())}</Text>
                </View>
                <TextInput style={[styles.paymentAmountInput, checkoutFieldErrors.paymentAmount && styles.inputInvalid]} placeholder={formatMoney(cartTotal())} keyboardType="numeric" value={deliveryForm.paymentAmount || formatMoney(cartTotal())} onChangeText={(text) => setDeliveryForm((f) => ({ ...f, paymentAmount: text }))} />
              </View>
              {checkoutFieldErrors.paymentAmount ? (
                <Text style={[styles.messageText, styles.errorText, styles.fieldErrorText]}>{checkoutFieldErrors.paymentAmount}</Text>
              ) : null}
            </View>

            <View style={[styles.cartSummaryPanel, viewportWidth >= 900 && styles.cartSummaryPanelWide]}>
              <View style={styles.panelTitleRow}>
                <View style={styles.panelIconTile}>
                  <MaterialCommunityIcons name="cart-outline" size={26} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={styles.panelTitle}>Cart</Text>
                  <Text style={styles.panelSubtitle}>Review your items and total</Text>
                </View>
              </View>

              <View style={styles.summaryDivider} />
              {cart.length ? cart.map((item) => (
                <View key={item.sku} style={styles.summaryItemRow}>
                  {item?.imageUrl ? (
                    <Image source={{ uri: item.imageUrl }} style={styles.summaryItemImage} resizeMode="contain" />
                  ) : (
                    <View style={styles.summaryItemImage}>
                      <MaterialCommunityIcons name="package-variant" size={26} color="#078F88" />
                    </View>
                  )}
                  <View style={styles.summaryItemInfo}>
                    <Text style={styles.summaryItemName} numberOfLines={2}>{item.name}</Text>
                    <View style={styles.summaryQtyRow}>
                      <Text style={styles.summaryQtyText}>Qty: {Math.round(item.qty)}</Text>
                      <TouchableOpacity style={styles.summaryQtyButton} onPress={() => updateCartQty(item, Math.round(Number(item.qty || 1)) - 1)}>
                        <Text style={styles.summaryQtyButtonText}>-</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.summaryQtyButton} onPress={() => updateCartQty(item, Math.round(Number(item.qty || 1)) + 1)}>
                        <Text style={styles.summaryQtyButtonText}>+</Text>
                      </TouchableOpacity>
                      <TouchableOpacity onPress={() => removeCartItem(item)}>
                        <MaterialCommunityIcons name="trash-can-outline" size={18} color="#D94848" />
                      </TouchableOpacity>
                    </View>
                  </View>
                  <Text style={styles.summaryItemPrice}>{formatMoney(Math.round(Number(item.price || 0)) * Math.round(Number(item.qty || 1)))}</Text>
                </View>
              )) : (
                <View style={styles.emptyCartState}>
                  <MaterialCommunityIcons name="cart-off" size={30} color="#5F6F8A" />
                  <Text style={styles.panelSubtitle}>Cart is empty. Add products from Products.</Text>
                </View>
              )}

              <View style={styles.summaryDivider} />
              <View style={styles.totalLine}>
                <Text style={styles.totalLabel}>Subtotal</Text>
                <Text style={styles.totalText}>{formatMoney(cartTotal())}</Text>
              </View>
              <View style={styles.summaryDivider} />
              <View style={styles.totalLine}>
                <View>
                  <Text style={styles.grandTotalLabel}>Total</Text>
                  <Text style={styles.vatText}>VAT included</Text>
                </View>
                <Text style={styles.grandTotalValue}>{formatMoney(cartTotal())}</Text>
              </View>
              <View style={styles.readyBox}>
                <MaterialCommunityIcons name="check-circle-outline" size={30} color="#078F88" />
                <View>
                  <Text style={styles.readyTitle}>{cart.length ? "Ready" : "Waiting for items"}</Text>
                  <Text style={styles.readyText}>{cart.length ? "You can proceed to payment" : "Add products to start checkout"}</Text>
                </View>
              </View>
              <TouchableOpacity style={[styles.placeOrderButton, !cart.length && styles.disabledButton]} onPress={checkoutCart} disabled={!cart.length}>
                <MaterialCommunityIcons name="check" size={19} color="#FFFFFF" />
                <Text style={styles.primaryText}>Pay for goods</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {screen === "orders" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Orders</Text>
            {orders.length ? orders.map((order) => (
              <View key={order.id} style={styles.card}>
                <Text style={styles.cardTitle}>{`${order.id} / ${formatMoney(order.total)}`}</Text>
                <Text style={styles.cardMeta}>{`${order.paymentStatus || "Payment Successful"} / ${order.paymentMethod || "Payment method"} / ${order.status || "Processing"}`}</Text>
                <Text style={styles.cardMeta}>{`Receipt ${order.receiptNumber || "generated"}`}</Text>
                <Text style={styles.cardMeta}>{`Phone: ${order.customerPhone || order.delivery?.phone || "Not recorded"}`}</Text>
                <Text style={styles.cardMeta}>{`Location: ${order.customerLocation || "Not specified"}`}</Text>
                <Text style={styles.cardMeta}>{`Amount paid: ${formatMoney(order.amountPaid)}`}</Text>
              </View>
            )) : <Text style={styles.cardMeta}>No orders yet. Checkout receipts will appear here.</Text>}
          </View>
        )}

        {screen === "queries" && (
          <View style={styles.card}>
            <Text style={styles.cardTitle}>Customer Queries</Text>
            <Text style={styles.fieldLabel}>Request type</Text>
            <View style={styles.typeRow}>
              {[["Question", "question-answer"], ["Complaint", "alert-circle-outline"], ["Delivery Tracking", "truck-outline"]].map(([type, icon]) => (
                <TouchableOpacity
                  key={type}
                  style={[styles.typeButton, queryDraft.requestType === type && styles.typeButtonActive]}
                  onPress={() => setQueryDraft((current) => ({ ...current, requestType: type }))}
                >
                  <MaterialCommunityIcons name={icon} size={18} color={queryDraft.requestType === type ? "#FFFFFF" : "#253858"} />
                  <Text style={[styles.typeText, queryDraft.requestType === type && styles.typeTextActive]}>{type}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.fieldLabel}>Contact phone or email</Text>
            <TextInput
              style={[styles.input, queryDraft.anonymous && styles.inputDisabled]}
              placeholder="Enter phone or email"
              value={queryDraft.contacts}
              onChangeText={(text) => setQueryDraft((current) => ({ ...current, contacts: text }))}
              editable={!queryDraft.anonymous}
            />
            <View style={[styles.row, styles.anonymousRow]}>
              <TouchableOpacity style={[styles.checkbox, queryDraft.anonymous && styles.checkboxActive]} onPress={() => setQueryDraft((current) => ({ ...current, anonymous: !current.anonymous, contacts: current.anonymous ? current.contacts : "" }))}>
                {queryDraft.anonymous ? <Text style={styles.checkboxMark}>✓</Text> : null}
              </TouchableOpacity>
              <Text style={styles.checkboxLabel}>Submit anonymously</Text>
            </View>
            <Text style={styles.fieldLabel}>Message</Text>
            <TextInput
              style={[styles.input, styles.textArea]}
              placeholder="Write your complaint or question"
              value={queryDraft.message}
              onChangeText={(text) => setQueryDraft((current) => ({ ...current, message: text }))}
              multiline
            />
            {queryStatus ? <Text style={styles.messageText}>{queryStatus}</Text> : null}
            <TouchableOpacity style={styles.primaryButton} onPress={submitTicket}>
              <Text style={styles.primaryText}>Send query</Text>
            </TouchableOpacity>

            <Text style={[styles.cardTitle, { marginTop: 24 }]}>Your messages</Text>
            {tickets.length ? tickets.map((ticket) => (
              <View key={ticket.id || ticket.docId} style={[styles.card, styles.ticketCard]}>
                <Text style={styles.cardMeta}>{ticket.requestType || "Question"} • {ticket.status || "Submitted"}</Text>
                <Text style={styles.cardText}>{ticket.message}</Text>
                <Text style={styles.cardMeta}>Response:</Text>
                <Text style={styles.cardText}>{ticket.response || "Awaiting admin response"}</Text>
              </View>
            )) : <Text style={styles.cardMeta}>No queries yet. Send one using the form above.</Text>}
          </View>
        )}
      </ScrollView>
      <View style={styles.footer}>
        {renderNavButton("products", "Products")}
        {renderNavButton("cart", "Cart")}
        {renderNavButton("orders", "Orders")}
        {renderNavButton("queries", "Queries")}
      </View>
    </SafeAreaView>
  );
}


const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#F7F9FC" },
  header: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#F7F9FC"
  },
  headerTitleRow: { flexDirection: "row", alignItems: "center", flex: 1, minWidth: 0 },
  brandTile: {
    width: 44,
    height: 44,
    borderRadius: 8,
    backgroundColor: "#078F88",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10
  },
  brandMark: { fontSize: 21, fontWeight: "900", color: "#FFFFFF" },
  subtitle: { fontSize: 12, color: "#344563", marginBottom: 1, fontWeight: "700" },
  title: { fontSize: 25, fontWeight: "900", color: "#071226" },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    width: 40,
    minHeight: 40,
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D9E0EA"
  },
  logoutText: { color: "#05746F", fontWeight: "800", fontSize: 12 },
  content: { paddingHorizontal: 14, paddingBottom: 104 },
  pageTitle: { fontSize: 28, fontWeight: "900", marginBottom: 16, color: "#071226" },
  authContainer: { flexGrow: 1, justifyContent: "center", padding: 20, backgroundColor: "#F7F9FC" },
  input: {
    minHeight: 48,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    paddingHorizontal: 13,
    paddingVertical: 11,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    color: "#071226",
    placeholderTextColor: "#94A3B8"
  },
  fieldLabel: {
    color: "#071226",
    fontWeight: "900",
    fontSize: 14,
    marginBottom: 6,
    marginTop: 4
  },
  textArea: { minHeight: 104, textAlignVertical: "top" },
  typeRow: { flexDirection: "row", flexWrap: "wrap", marginBottom: 10 },
  typeButton: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    backgroundColor: "#FFFFFF",
    marginRight: 8,
    marginBottom: 8
  },
  typeButtonActive: { backgroundColor: "#05746F", borderColor: "#05746F" },
  typeText: { color: "#334155", fontWeight: "700" },
  typeTextActive: { color: "#FFFFFF" },
  inputDisabled: { backgroundColor: "#F1F5F9" },
  anonymousRow: { alignItems: "center", marginBottom: 12 },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    alignItems: "center",
    justifyContent: "center",
    marginRight: 10,
    backgroundColor: "#FFFFFF"
  },
  checkboxActive: { backgroundColor: "#05746F", borderColor: "#05746F" },
  checkboxMark: { color: "#FFFFFF", fontWeight: "900" },
  checkboxLabel: { color: "#334155", fontWeight: "700" },
  ticketCard: { backgroundColor: "#F8FAFC", borderColor: "#D9E0EA", borderWidth: 1, padding: 14, marginTop: 12 },
  primaryButton: { backgroundColor: "#078F88", padding: 14, borderRadius: 8, alignItems: "center", marginTop: 8 },
  primaryText: { color: "#FFFFFF", fontWeight: "900" },
  ghostButton: {
    padding: 14,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 8,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    backgroundColor: "#FFFFFF"
  },
  ghostText: { color: "#334155", fontWeight: "800" },
  messageText: { marginBottom: 12, fontWeight: "800" },
  errorText: { color: "#B91C1C" },
  checkoutErrors: {
    backgroundColor: "#FFF1F2",
    borderWidth: 1,
    borderColor: "#FECACA",
    borderRadius: 8,
    padding: 12,
    marginBottom: 12
  },
  successText: { color: "#16A34A" },
  warningText: { color: "#B45309" },
  inputInvalid: { borderColor: "#B91C1C", shadowColor: "#B91C1C", shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 0 } },
  fieldErrorText: { marginTop: 8, color: "#B91C1C", fontSize: 13 },
  summaryCard: { backgroundColor: "#FFFFFF", borderRadius: 8, padding: 18, marginBottom: 16, borderWidth: 1, borderColor: "#D9E0EA" },
  summaryTitle: { fontSize: 14, color: "#64748B", marginBottom: 6 },
  summaryValue: { fontSize: 28, fontWeight: "800", color: "#071226" },
  summaryMeta: { fontSize: 12, color: "#64748B", marginTop: 4 },
  scanCard: { backgroundColor: "#E4F7F5", borderRadius: 8, padding: 16, marginBottom: 16 },
  scanTitle: { fontSize: 16, fontWeight: "800", color: "#05746F" },
  scanMeta: { fontSize: 14, color: "#075E59", marginTop: 8 },
  mobileHero: {
    minHeight: 112,
    borderRadius: 8,
    padding: 16,
    marginBottom: 14,
    backgroundColor: "#081326",
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between"
  },
  mobileEyebrow: { color: "#A9DCD8", fontSize: 12, fontWeight: "800", marginBottom: 6 },
  mobileHeroTitle: { color: "#FFFFFF", fontSize: 25, fontWeight: "900", lineHeight: 30 },
  heroMetric: {
    width: 66,
    minHeight: 62,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    alignItems: "center",
    justifyContent: "center"
  },
  heroMetricValue: { color: "#FFFFFF", fontSize: 22, fontWeight: "900" },
  heroMetricLabel: { color: "#A9DCD8", fontSize: 11, fontWeight: "800" },
  filterPanel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 12,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    shadowColor: "#071226",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2
  },
  filterHeader: {
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 6
  },
  filterPanelTitle: { color: "#071226", fontSize: 14, fontWeight: "900" },
  clearFilterButton: {
    minHeight: 30,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    borderRadius: 999,
    backgroundColor: "#E4F7F5"
  },
  clearFilterText: { color: "#05746F", fontSize: 12, fontWeight: "900" },
  searchField: {
    minHeight: 50,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    backgroundColor: "#FFFFFF",
    paddingHorizontal: 14,
    marginBottom: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 8
  },
  searchInput: { flex: 1, color: "#071226", paddingVertical: 10, fontWeight: "700", placeholderTextColor: "#94A3B8" },
  filterLabel: { color: "#0A2B5A", fontSize: 12, fontWeight: "900", marginBottom: 7, marginTop: 6 },
  filterRow: { flexDirection: "row", flexWrap: "nowrap", marginBottom: 10 },
  chipScroller: { paddingRight: 6, paddingBottom: 2 },
  chip: {
    minHeight: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    paddingVertical: 8,
    paddingHorizontal: 14,
    marginRight: 8,
    marginBottom: 6,
    backgroundColor: "#FFFFFF"
  },
  chipText: { color: "#071226", fontWeight: "800", fontSize: 12 },
  chipActive: { backgroundColor: "#078F88", borderColor: "#078F88" },
  chipTextActive: { color: "#FFFFFF" },
  compactFilterGrid: { flexDirection: "row", gap: 10 },
  compactFilterBlock: { flex: 1, minWidth: 0 },
  priceRow: { flexDirection: "row", gap: 10, marginBottom: 10 },
  priceInput: { flex: 1, minHeight: 42, marginBottom: 0 },
  sectionHeader: {
    minHeight: 36,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8
  },
  sectionTitleDark: { color: "#071226", fontSize: 18, fontWeight: "900" },
  sectionMeta: { color: "#728099", fontSize: 12, fontWeight: "800" },
  productGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    rowGap: 12
  },
  card: {
    position: "relative",
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    shadowColor: "#071226",
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2
  },
  cartDashboard: {
    gap: 14,
    width: "100%"
  },
  cartDashboardWide: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 18
  },
  checkoutPanel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    shadowColor: "#071226",
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2
  },
  checkoutPanelWide: { flex: 1.55 },
  cartSummaryPanel: {
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 16,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    shadowColor: "#071226",
    shadowOpacity: 0.07,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
    elevation: 2
  },
  cartSummaryPanelWide: { flex: 1, maxWidth: 560 },
  panelTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 16
  },
  panelIconTile: {
    width: 50,
    height: 50,
    borderRadius: 8,
    backgroundColor: "#078F88",
    alignItems: "center",
    justifyContent: "center"
  },
  panelTitle: { color: "#071226", fontSize: 20, fontWeight: "900", lineHeight: 24 },
  panelSubtitle: { color: "#5F6F8A", fontSize: 13, fontWeight: "700", marginTop: 3 },
  iconInput: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    marginBottom: 12
  },
  iconTextInput: {
    flex: 1,
    minHeight: 46,
    color: "#071226",
    fontWeight: "700",
    placeholderTextColor: "#94A3B8"
  },
  readOnlyMerchantText: {
    flex: 1,
    minHeight: 46,
    color: "#078F88",
    fontWeight: "700",
    fontSize: 16,
    paddingVertical: 12,
    paddingHorizontal: 12
  },
  formSplitRow: { flexDirection: "row", gap: 12 },
  formSplitColumn: { flexDirection: "column", gap: 0 },
  formSplitInput: { flex: 1 },
  addressInput: { minHeight: 92, alignItems: "flex-start", paddingTop: 14 },
  addressText: { minHeight: 76, textAlignVertical: "top" },
  methodTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 4,
    marginBottom: 10
  },
  methodIconTile: {
    width: 48,
    height: 48,
    borderRadius: 8,
    backgroundColor: "#078F88",
    alignItems: "center",
    justifyContent: "center"
  },
  methodTitle: { color: "#071226", fontSize: 15, fontWeight: "900" },
  segmentedControl: {
    flexDirection: "row",
    borderWidth: 1,
    borderColor: "#D9E0EA",
    borderRadius: 8,
    padding: 4,
    marginBottom: 12,
    backgroundColor: "#FFFFFF"
  },
  segmentOption: {
    flex: 1,
    minHeight: 42,
    borderRadius: 7,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  segmentOptionActive: { backgroundColor: "#078F88" },
  segmentText: { color: "#5F6F8A", fontWeight: "900", fontSize: 13 },
  segmentTextActive: { color: "#FFFFFF" },
  paymentGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 18
  },
  paymentOption: {
    flex: 1,
    minWidth: 90,
    minHeight: 70,
    borderWidth: 2,
    borderColor: "#D9E0EA",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#FFFFFF"
  },
  paymentOptionActive: {
    borderColor: "#078F88",
    borderWidth: 2,
    backgroundColor: "#F2FBFA"
  },
  radioDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
    borderColor: "#D9E0EA",
    backgroundColor: "#FFFFFF",
    position: "absolute",
    top: 8,
    right: 8
  },
  radioDotActive: {
    borderWidth: 6,
    borderColor: "#078F88",
    backgroundColor: "#078F88"
  },
  paymentText: { color: "#071226", fontWeight: "700", fontSize: 12, textAlign: "center" },
  paymentLogo: { width: 28, height: 28 },
  amountRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    gap: 14,
    marginTop: 4
  },
  amountLabel: { color: "#5F6F8A", fontSize: 12, fontWeight: "800", marginBottom: 5 },
  amountValue: { color: "#078F88", fontSize: 22, fontWeight: "900" },
  paymentAmountInput: {
    minHeight: 36,
    flex: 1,
    maxWidth: 220,
    borderRadius: 999,
    backgroundColor: "#E4F7F5",
    paddingHorizontal: 14,
    color: "#071226",
    fontWeight: "800",
    placeholderTextColor: "#94A3B8"
  },
  summaryDivider: {
    height: 1,
    backgroundColor: "#E4EAF2",
    marginVertical: 12
  },
  summaryItemRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4
  },
  summaryItemImage: {
    width: 92,
    height: 66,
    borderWidth: 1,
    borderColor: "#E4EAF2",
    borderRadius: 8,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center"
  },
  summaryItemInfo: { flex: 1, minWidth: 0 },
  summaryItemName: { color: "#071226", fontSize: 14, fontWeight: "900", marginBottom: 8 },
  summaryQtyRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  summaryQtyText: { color: "#5F6F8A", fontSize: 12, fontWeight: "800" },
  summaryQtyButton: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: "#E4F7F5",
    alignItems: "center",
    justifyContent: "center"
  },
  summaryQtyButtonText: { color: "#078F88", fontWeight: "900", fontSize: 15 },
  summaryItemPrice: { color: "#071226", fontSize: 14, fontWeight: "900" },
  emptyCartState: {
    minHeight: 120,
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  totalLine: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12
  },
  totalLabel: { color: "#071226", fontSize: 14, fontWeight: "800" },
  totalText: { color: "#071226", fontSize: 15, fontWeight: "900" },
  grandTotalLabel: { color: "#071226", fontSize: 18, fontWeight: "900" },
  vatText: { color: "#5F6F8A", fontSize: 12, fontWeight: "700", marginTop: 4 },
  grandTotalValue: { color: "#078F88", fontSize: 23, fontWeight: "900" },
  readyBox: {
    minHeight: 76,
    borderRadius: 8,
    backgroundColor: "#E4F7F5",
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    marginTop: 18,
    marginBottom: 12
  },
  readyTitle: { color: "#078F88", fontSize: 16, fontWeight: "900" },
  readyText: { color: "#078F88", fontSize: 12, fontWeight: "700", marginTop: 3 },
  placeOrderButton: {
    minHeight: 46,
    borderRadius: 8,
    backgroundColor: "#078F88",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8
  },
  productCard: {
    position: "relative",
    width: "48%",
    minHeight: 314,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    shadowColor: "#071226",
    shadowOpacity: 0.07,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 7 },
    elevation: 2
  },
  favoriteButton: {
    position: "absolute",
    top: 8,
    right: 8,
    zIndex: 2,
    minWidth: 46,
    height: 32,
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#E4EAF2",
    paddingHorizontal: 8,
    flexDirection: "row",
    gap: 4,
    alignItems: "center",
    justifyContent: "center"
  },
  favoriteButtonActive: { backgroundColor: "#078F88", borderColor: "#078F88" },
  favoriteCount: { color: "#253858", fontSize: 11, fontWeight: "900" },
  favoriteCountActive: { color: "#FFFFFF" },
  productImage: { width: "100%", borderRadius: 8, marginBottom: 10, backgroundColor: "#FFFFFF" },
  productImagePlaceholder: {
    width: "100%",
    borderRadius: 8,
    marginBottom: 10,
    backgroundColor: "#E4F7F5",
    alignItems: "center",
    justifyContent: "center"
  },
  cardTitle: { fontSize: 14, fontWeight: "900", color: "#071226", marginBottom: 5, lineHeight: 18 },
  cardMeta: { fontSize: 12, color: "#728099", marginBottom: 7, fontWeight: "700", lineHeight: 16 },
  priceText: { fontSize: 17, color: "#078F88", fontWeight: "900", marginBottom: 9 },
  availabilityBadge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "#EEF2F6",
    paddingVertical: 5,
    paddingHorizontal: 8,
    marginBottom: 10,
    backgroundColor: "#FFFFFF"
  },
  statusDot: { width: 8, height: 8, borderRadius: 999, backgroundColor: "#10C84A", marginRight: 8 },
  statusDotWarn: { backgroundColor: "#D94848" },
  availabilityText: { color: "#078F88", fontWeight: "800", fontSize: 12 },
  actionButton: {
    flex: 1,
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#078F88",
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8
  },
  outlineActionButton: {
    width: 40,
    minHeight: 38,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    borderWidth: 1,
    borderColor: "#078F88",
    backgroundColor: "#FFFFFF",
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 8,
    marginRight: 8
  },
  outlineActionText: { color: "#05746F", fontWeight: "900", fontSize: 12 },
  actionText: { color: "#FFFFFF", fontWeight: "900", fontSize: 12 },
  row: { flexDirection: "row", flexWrap: "nowrap", marginTop: 2 },
  rowCenter: { flexDirection: "row", justifyContent: "center", alignItems: "center", flexWrap: "wrap", marginVertical: 8 },
  section: { marginBottom: 12 },
  sectionTitle: { fontWeight: "800", marginBottom: 8, color: "#334155" },
  okText: { color: "#166534", fontWeight: "800" },
  warnText: { color: "#D94848", fontWeight: "800" },
  cartRow: {
    backgroundColor: "#F8FAFC",
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "#E4EAF2"
  },
  cartInfo: { flex: 1 },
  cartImage: { width: "100%", height: 118, borderRadius: 8, marginBottom: 10, backgroundColor: "#E2E8F0" },
  quantityRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    width: 128,
    marginTop: 8,
    marginBottom: 2
  },
  qtyButton: { backgroundColor: "#078F88", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8 },
  deleteButton: { backgroundColor: "#D94848", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, marginTop: 8, alignSelf: "flex-start" },
  statusBadge: { borderRadius: 8, padding: 10, backgroundColor: "#E4F7F5", marginBottom: 12, color: "#071226", fontWeight: "800" },
  footer: {
    position: "absolute",
    bottom: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    justifyContent: "space-between",
    padding: 6,
    backgroundColor: "#FFFFFF",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#D9E0EA",
    shadowColor: "#071226",
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 5
  },
  tabButton: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 52, paddingVertical: 7, marginHorizontal: 2, borderRadius: 8, backgroundColor: "#FFFFFF" },
  tabButtonActive: { backgroundColor: "#078F88" },
  tabText: { color: "#253858", fontWeight: "800", fontSize: 12, marginTop: 2 },
  tabTextActive: { color: "#FFFFFF" },
  disabledButton: { backgroundColor: "#94A3B8", borderColor: "#94A3B8" },
  scannerContainer: { height: 280, borderRadius: 8, overflow: "hidden", marginTop: 12 },
  scanner: { flex: 1 },
  textCenter: { textAlign: "center" },
  passwordContainer: { position: "relative", marginBottom: 12 },
  passwordInput: { backgroundColor: "#FFFFFF", borderRadius: 8, padding: 12, borderWidth: 1, borderColor: "#D9E0EA", paddingRight: 48, color: "#071226", placeholderTextColor: "#94A3B8" },
  eyeButton: { position: "absolute", right: 12, top: "50%", transform: [{ translateY: -12 }] }
});
