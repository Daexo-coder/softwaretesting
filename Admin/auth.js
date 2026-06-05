import { doc, getDocs, collection, serverTimestamp, setDoc } from "firebase/firestore";
import { adminDb, firebaseReady } from "./firebase.js";
import { 
  validateName, 
  validateEmail, 
  validatePassword,
  validatePasswordMatch,
  normalizeSpaces,
  trimText,
  setupFieldValidation,
  createErrorDisplay
} from "./validations.js";

const MAX_ADMINS = 5;
const ACCOUNTS_KEY = "ict-admin-accounts";
const SESSION_KEY = "ict-admin-session";

const registerForm = document.getElementById("adminRegisterForm");
const loginForm = document.getElementById("adminLoginForm");
const notice = document.getElementById("authNotice");
const showLoginBtn = document.getElementById("showLoginBtn");
const showRegisterBtn = document.getElementById("showRegisterBtn");

function readAccounts() {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNTS_KEY) || "[]");
  } catch {
    return [];
  }
}

function writeAccounts(accounts) {
  localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

function notify(type, message) {
  notice.hidden = false;
  notice.className = `auth-notice ${type}`;
  notice.textContent = message;
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => {
    notice.hidden = true;
  }, 5000);
}

function showPanel(panel) {
  const isLogin = panel === "login";
  registerForm.reset();
  loginForm.reset();
  loginForm.hidden = !isLogin;
  registerForm.hidden = isLogin;
  clearAllFieldErrors();
}

function normalize(form) {
  const data = new FormData(form);
  return {
    firstName: normalizeSpaces(data.get("firstName") || ""),
    secondName: normalizeSpaces(data.get("secondName") || ""),
    email: trimText(data.get("email") || "").toLowerCase(),
    password: String(data.get("password") || ""),
    confirmPassword: String(data.get("confirmPassword") || "")
  };
}

function validateAdmin(details) {
  const firstNameError = validateName(details.firstName, "First Name", { max: 20 });
  if (firstNameError) return firstNameError;

  const secondNameError = validateName(details.secondName, "Second Name", { max: 20 });
  if (secondNameError) return secondNameError;

  const emailError = validateEmail(details.email, "Email address");
  if (emailError) return emailError;

  const passwordError = validatePassword(details.password, "Password", {
    minLength: 6
  });
  if (passwordError) return passwordError;

  const passwordMatchError = validatePasswordMatch(details.password, details.confirmPassword, "Passwords");
  if (passwordMatchError) return passwordMatchError;

  return "";
}

async function recordAdminUser(details) {
  if (!firebaseReady) return true;
  const id = details.id || `admin-${Date.now()}`;
  await setDoc(doc(adminDb, "adminUsers", id), {
    id,
    firstName: details.firstName,
    secondName: details.secondName,
    name: `${details.firstName} ${details.secondName}`,
    email: details.email,
    password: details.password,
    role: "Admin",
    roleId: "role-admin",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp()
  }, { merge: true });
  return true;
}

async function syncFirebaseAdmins() {
  if (!firebaseReady) return;
  try {
    const snapshot = await getDocs(collection(adminDb, "adminUsers"));
    const firebaseAccounts = snapshot.docs
      .map((item) => ({ ...item.data(), id: item.data().id || item.id }))
      .filter((item) => item.firstName && item.secondName && item.email && item.password);
    if (!firebaseAccounts.length) return;
    const local = readAccounts();
    const merged = [...local];
    firebaseAccounts.forEach((account) => {
      if (!merged.some((item) => item.email === account.email)) merged.push(account);
    });
    writeAccounts(merged.slice(0, MAX_ADMINS));
  } catch (error) {
    console.error(error);
  }
}

function setupFormFieldValidation(form, fieldConfigs) {
  const errorElements = {};
  
  // Create error display elements for each field
  Object.entries(fieldConfigs).forEach(([fieldName, config]) => {
    const input = form.querySelector(config.selector);
    if (!input) return;
    
    const errorDiv = createErrorDisplay(fieldName);
    input.parentNode.appendChild(errorDiv);
    errorElements[fieldName] = errorDiv;
    
    // Setup real-time validation
    setupFieldValidation(input, config.validator, {
      feedbackElement: errorDiv,
      errorClass: "input-invalid"
    });
  });
  
  return errorElements;
}

function clearAllFieldErrors() {
  document.querySelectorAll(".field-error-message").forEach(el => {
    el.textContent = "";
    el.style.display = "none";
  });
  document.querySelectorAll(".input-invalid").forEach(el => {
    el.classList.remove("input-invalid");
  });
}

function validateAllFields(form, fieldConfigs) {
  const errors = {};
  
  Object.entries(fieldConfigs).forEach(([fieldName, config]) => {
    const input = form.querySelector(config.selector);
    if (!input) return;
    
    const error = config.validator(input.value);
    if (error) {
      errors[fieldName] = error;
      const errorDiv = input.parentNode.querySelector(".field-error-message");
      if (errorDiv) {
        errorDiv.textContent = error;
        errorDiv.style.display = "block";
      }
      input.classList.add("input-invalid");
    }
  });
  
  return errors;
}

// Setup validation for register form
const registerFieldConfigs = {
  firstName: {
    selector: "#registerFirstName",
    validator: (value) => validateName(value, "First Name", { max: 20 })
  },
  secondName: {
    selector: "#registerSecondName",
    validator: (value) => validateName(value, "Second Name", { max: 20 })
  },
  email: {
    selector: "#registerEmail",
    validator: (value) => validateEmail(value, "Email address")
  },
  password: {
    selector: "#registerPassword",
    validator: (value) => validatePassword(value, "Password", {
      minLength: 6
    })
  },
  confirmPassword: {
    selector: "#registerConfirmPassword",
    validator: (value) => {
      const password = document.getElementById("registerPassword").value;
      return validatePasswordMatch(password, value, "Passwords");
    }
  }
};

setupFormFieldValidation(registerForm, registerFieldConfigs);

// Setup password visibility toggles
function setupPasswordToggle() {
  document.querySelectorAll(".password-toggle").forEach(button => {
    button.addEventListener("click", (e) => {
      e.preventDefault();
      const targetId = button.getAttribute("data-target");
      const inputField = document.getElementById(targetId);
      
      if (inputField.type === "password") {
        inputField.type = "text";
        button.textContent = "👁️";
        button.setAttribute("aria-label", "Hide password");
      } else {
        inputField.type = "password";
        button.textContent = "👁‍🗨️";
        button.setAttribute("aria-label", "Show password");
      }
    });
  });
}

setupPasswordToggle();

// Setup validation for login form
const loginFieldConfigs = {
  email: {
    selector: "#loginEmail",
    validator: (value) => validateEmail(value, "Email address")
  },
  password: {
    selector: "#loginPassword",
    validator: (value) => validatePassword(value, "Password", {
      minLength: 6
    })
  }
};

setupFormFieldValidation(loginForm, loginFieldConfigs);

registerForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  
  // Validate all fields before submission
  const fieldErrors = validateAllFields(registerForm, registerFieldConfigs);
  if (Object.keys(fieldErrors).length > 0) {
    notify("error", `Registration unsuccessful: ${Object.values(fieldErrors)[0]}`);
    return;
  }
  
  const accounts = readAccounts();
  const details = normalize(registerForm);
  const validation = validateAdmin(details);

  if (validation) {
    notify("error", `Registration unsuccessful: ${validation}`);
    return;
  }

  if (accounts.length >= MAX_ADMINS) {
    notify("error", "Registration unsuccessful: the system only allows up to 5 admins.");
    return;
  }

  if (accounts.some((account) => account.email === details.email)) {
    notify("error", "Registration unsuccessful: an admin with this Gmail address already exists.");
    return;
  }

  const account = {
    ...details,
    id: `admin-${Date.now()}`,
    createdAt: new Date().toISOString()
  };

  try {
    await recordAdminUser(account);
  } catch (error) {
    console.error(error);
    notify("error", `Registration unsuccessful: ${error.message || "could not be recorded."}`);
    return;
  }

  writeAccounts([...accounts, account]);
  registerForm.reset();
  clearAllFieldErrors();
  notify("success", "Registration successful: admin recorded. Please log in.");
  showPanel("login");
});

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  
  // Validate all fields before submission
  const fieldErrors = validateAllFields(loginForm, loginFieldConfigs);
  if (Object.keys(fieldErrors).length > 0) {
    notify("error", `Login unsuccessful: ${Object.values(fieldErrors)[0]}`);
    return;
  }
  
  const accounts = readAccounts();
  const email = trimText(new FormData(loginForm).get("email") || "").toLowerCase();
  const password = String(new FormData(loginForm).get("password") || "");

  const account = accounts.find((item) =>
    item.email === email && item.password === password
  );

  if (!account) {
    loginForm.reset();
    clearAllFieldErrors();
    notify("error", "Login unsuccessful: email and password do not match a registered admin.");
    return;
  }

  sessionStorage.setItem(SESSION_KEY, JSON.stringify({
    id: account.id,
    firstName: account.firstName,
    secondName: account.secondName,
    email: account.email
  }));
  window.location.href = "dashboard.html";
});

showLoginBtn.addEventListener("click", () => showPanel("login"));
showRegisterBtn.addEventListener("click", () => showPanel("register"));

syncFirebaseAdmins().finally(() => showPanel(readAccounts().length ? "login" : "register"));
