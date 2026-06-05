import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { doc, serverTimestamp, setDoc } from "firebase/firestore";
import "./styles.css";
import workbench from "./assets/workbench.svg";
import { customerDb, firebaseReady } from "./firebase.js";

const ACCOUNTS_KEY = "ict-customer-accounts";
const SESSION_KEY = "ict-customer-session";

// Validation patterns
const patterns = {
  plainTextWithHyphens: /^[A-Za-z0-9 -]+$/,
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  password: /^[A-Za-z0-9!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]+$/,
  specialChars: /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/
};

function trimText(value) {
  return String(value || "").trim();
}

function normalizeSpaces(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

function readAccounts() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]");
  } catch {
    return [];
  }
}

function saveAccounts(accounts) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function customerId(details) {
  return `customer-${details.email.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "").toLowerCase()}`;
}

async function recordCustomerProfile(details, id) {
  if (!firebaseReady) return;
  await setDoc(doc(customerDb, "customerProfiles", id), {
    id,
    firstName: details.firstName,
    secondName: details.secondName,
    name: `${details.firstName} ${details.secondName}`,
    email: details.email,
    accountType: "Retail Customer",
    source: "web-app",
    role: "customer",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }, { merge: true });
}

function validateName(value, fieldName = "Name", options = {}) {
  const { max = 30 } = options;
  const text = normalizeSpaces(value);

  if (!text) return `${fieldName} is required.`;
  if (!patterns.plainTextWithHyphens.test(text)) {
    return `${fieldName} must contain only letters, numbers, spaces, or hyphens.`;
  }
  if (text.length > max) return `${fieldName} must be ${max} characters or fewer.`;

  return "";
}

function validateEmail(value, fieldName = "Email address") {
  const text = trimText(value);

  if (!text) return `${fieldName} is required.`;
  if (!patterns.email.test(text)) {
    return `${fieldName} must be valid (e.g., name@example.com).`;
  }

  return "";
}

function validatePassword(value, fieldName = "Password") {
  const password = String(value || "");

  if (!password) return `${fieldName} is required.`;
  if (password.length < 6) return `${fieldName} must be at least 6 characters.`;
  if (!patterns.password.test(password)) {
    return `${fieldName} must use letters, numbers, and special characters.`;
  }
  if (!/[A-Za-z]/.test(password)) {
    return `${fieldName} must contain at least 1 letter.`;
  }
  if (!/\d/.test(password)) {
    return `${fieldName} must contain at least 1 number.`;
  }
  if (!patterns.specialChars.test(password)) {
    return `${fieldName} must contain at least 1 special character (!@#$%^&* etc).`;
  }

  return "";
}

function validate(details) {
  const firstNameError = validateName(details.firstName, "First Name", { max: 30 });
  if (firstNameError) return firstNameError;

  const secondNameError = validateName(details.secondName, "Second Name", { max: 30 });
  if (secondNameError) return secondNameError;

  const emailError = validateEmail(details.email, "Email address");
  if (emailError) return emailError;

  const passwordError = validatePassword(details.password, "Password");
  if (passwordError) return passwordError;

  return "";
}

function CustomerLogin() {
  const [mode, setMode] = useState(readAccounts().length ? "login" : "register");
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState("success");
  const [fieldErrors, setFieldErrors] = useState({});

  function formDetails(event) {
    const data = new FormData(event.currentTarget);
    return {
      firstName: normalizeSpaces(data.get("firstName") || ""),
      secondName: normalizeSpaces(data.get("secondName") || ""),
      email: trimText(data.get("email") || "").toLowerCase(),
      password: String(data.get("password") || "")
    };
  }

  function showNotice(type, message) {
    setNoticeType(type);
    setNotice(message);
    window.clearTimeout(showNotice.timer);
    showNotice.timer = window.setTimeout(() => {
      setNotice("");
    }, 5000);
  }

  function validateFields(details) {
    const errors = {};

    const firstNameError = validateName(details.firstName, "First Name", { max: 30 });
    if (firstNameError) errors.firstName = firstNameError;

    const secondNameError = validateName(details.secondName, "Second Name", { max: 30 });
    if (secondNameError) errors.secondName = secondNameError;

    const emailError = validateEmail(details.email, "Email address");
    if (emailError) errors.email = emailError;

    const passwordError = validatePassword(details.password, "Password");
    if (passwordError) errors.password = passwordError;

    return errors;
  }

  async function register(event) {
    event.preventDefault();
    const details = formDetails(event);
    const fieldErrors = validateFields(details);

    if (Object.keys(fieldErrors).length > 0) {
      setFieldErrors(fieldErrors);
      const firstError = Object.values(fieldErrors)[0];
      showNotice("error", `Registration unsuccessful: ${firstError}`);
      return;
    }

    setFieldErrors({});
    const error = validate(details);
    const accounts = readAccounts();

    if (error) {
      showNotice("error", `Registration unsuccessful: ${error}`);
      return;
    }

    if (accounts.some((account) => account.email === details.email)) {
      showNotice("error", "Registration unsuccessful: this email is already registered.");
      return;
    }

    const id = customerId(details);

    try {
      await recordCustomerProfile(details, id);
    } catch (profileError) {
      console.error(profileError);
      saveAccounts([...accounts, { ...details, id }]);
      event.currentTarget.reset();
      showNotice("success", "Registration successful locally. Firebase customerProfiles could not be updated right now.");
      setMode("login");
      return;
    }

    saveAccounts([...accounts, { ...details, id }]);
    event.currentTarget.reset();
    showNotice("success", "Registration successful: customer recorded in Firebase. Please log in.");
    setMode("login");
  }

  function login(event) {
    event.preventDefault();
    const details = formDetails(event);
    const fieldErrors = validateFields(details);

    if (Object.keys(fieldErrors).length > 0) {
      setFieldErrors(fieldErrors);
      const firstError = Object.values(fieldErrors)[0];
      showNotice("error", `Login unsuccessful: ${firstError}`);
      event.currentTarget.reset();
      return;
    }

    setFieldErrors({});
    const error = validate(details);

    if (error) {
      showNotice("error", `Login unsuccessful: ${error}`);
      event.currentTarget.reset();
      return;
    }

    const account = readAccounts().find((item) =>
      item.firstName.toLowerCase() === details.firstName.toLowerCase()
      && item.secondName.toLowerCase() === details.secondName.toLowerCase()
      && item.email === details.email
      && item.password === details.password
    );

    if (!account) {
      showNotice("error", "Login unsuccessful: the four login attributes do not match a registered customer.");
      event.currentTarget.reset();
      return;
    }

    localStorage.setItem(SESSION_KEY, JSON.stringify({
      id: account.id,
      firstName: account.firstName,
      secondName: account.secondName,
      email: account.email
    }));
    window.location.href = "index.html";
  }

  function switchMode(nextMode) {
    document.querySelector(".loginForm")?.reset();
    setMode(nextMode);
    setNotice("");
    setFieldErrors({});
  }

  const isLogin = mode === "login";

  return (
    <main className="loginPage">
      <section className="loginPanel">
        <div className="brandLockup">
          <span className="brandMark">DT</span>
          <div>
            <p className="eyebrow">Customer route</p>
            <h1>Client Portal</h1>
          </div>
        </div>
        {notice && <div className={`authNotice ${noticeType}`}>{notice}</div>}
        <form key={mode} className="loginForm" onSubmit={isLogin ? login : register}>
          <div>
            <p className="eyebrow">{isLogin ? "Customer login" : "Create customer"}</p>
            <h2>{isLogin ? "Enter registered details" : "Register before checkout"}</h2>
          </div>
          <label>
            First Name
            <input name="firstName" autoComplete="given-name" required />
            {fieldErrors.firstName && <span style={{ display: "block", color: "#d32f2f", fontSize: "0.875rem", marginTop: "4px" }}>{fieldErrors.firstName}</span>}
          </label>
          <label>
            Second Name
            <input name="secondName" autoComplete="family-name" required />
            {fieldErrors.secondName && <span style={{ display: "block", color: "#d32f2f", fontSize: "0.875rem", marginTop: "4px" }}>{fieldErrors.secondName}</span>}
          </label>
          <label>
            Email address
            <input name="email" type="email" autoComplete="email" required />
            {fieldErrors.email && <span style={{ display: "block", color: "#d32f2f", fontSize: "0.875rem", marginTop: "4px" }}>{fieldErrors.email}</span>}
          </label>
          <label>
            Password
            <input name="password" type="password" autoComplete={isLogin ? "current-password" : "new-password"} required />
            {fieldErrors.password && <span style={{ display: "block", color: "#d32f2f", fontSize: "0.875rem", marginTop: "4px" }}>{fieldErrors.password}</span>}
          </label>
          <button className="primaryButton" type="submit">
            <Icon name="login" />
            {isLogin ? "Enter customer portal" : "Register customer"}
          </button>
          <button className="ghostButton" type="button" onClick={() => switchMode(isLogin ? "register" : "login")}>
            {isLogin ? "Create account" : "Already have account, login"}
          </button>
        </form>
      </section>
      <aside className="loginVisual">
        <img src={workbench} alt="Customer portal preview" />
      </aside>
    </main>
  );
}

function Icon({ name }) {
  const paths = {
    login: <path d="M7 6h7l4 6-4 6H7v-3h5l2-3-2-3H7V6Zm-4 5h7v2H3v-2Z" />
  };
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

createRoot(document.getElementById("root")).render(<CustomerLogin />);
