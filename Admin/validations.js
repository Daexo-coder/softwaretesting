// Comprehensive validation utilities for Admin panel
// Provides real-time input validation and error messages

// Regex patterns for different input types
const patterns = {
  plainText: /^[A-Za-z0-9 ]+$/, // letters, numbers, spaces only
  plainTextWithHyphens: /^[A-Za-z0-9 -]+$/, // letters, numbers, spaces, hyphens
  email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
  money: /^\d+(\.\d{1,2})?$/, // numbers with up to 2 decimal places
  wholeNumber: /^\d+$/, // whole numbers only
  phone: /^\d{7,15}$/, // phone numbers 7-15 digits
  alphanumeric: /^[A-Za-z0-9]+$/ // no spaces, letters and numbers only
};

// String cleaning utilities
export function trimText(value) {
  return String(value || "").trim();
}

export function normalizeSpaces(value) {
  return String(value || "").trim().replace(/\s+/g, " ");
}

export function extractDigits(value) {
  return String(value || "").replace(/\D/g, "");
}

// Generic validation functions
export function isRequired(value, fieldName = "This field") {
  const text = trimText(value);
  return !text ? `${fieldName} is required.` : "";
}

export function hasValidLength(value, { min = 0, max = Infinity, fieldName = "Text" } = {}) {
  const text = trimText(value);
  if (text.length < min) return `${fieldName} must be at least ${min} characters.`;
  if (text.length > max) return `${fieldName} must be ${max} characters or fewer.`;
  return "";
}

export function hasNoSpecialCharacters(value, fieldName = "This field") {
  const text = trimText(value);
  if (!patterns.plainText.test(text)) {
    return `${fieldName} must contain only letters, numbers, and spaces.`;
  }
  return "";
}

// Field-specific validators
export function validateName(value, fieldName = "Name", options = {}) {
  const { required = true, max = 30 } = options;
  
  let error = required ? isRequired(value, fieldName) : "";
  if (error) return error;
  
  const text = normalizeSpaces(value);
  
  error = hasValidLength(text, { min: required ? 1 : 0, max, fieldName });
  if (error) return error;
  
  error = hasNoSpecialCharacters(text, fieldName);
  if (error) return error;
  
  return "";
}

export function validateEmail(value, fieldName = "Email address") {
  const text = trimText(value);
  
  if (!text) return `${fieldName} is required.`;
  if (!patterns.email.test(text)) {
    return `${fieldName} must be valid, for example name@example.com.`;
  }
  
  return "";
}

export function validatePassword(value, fieldName = "Password", options = {}) {
  const { 
    minLength = 6, 
    requireSpecial = false, 
    requireNumber = false,
    requireUpperCase = false 
  } = options;
  
  const password = String(value || "");
  
  if (!password) return `${fieldName} is required.`;
  if (password.length < minLength) {
    return `${fieldName} must be at least ${minLength} characters.`;
  }
  
  if (requireSpecial && !/[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?`~]/.test(password)) {
    return `${fieldName} must contain at least 1 special character (!@#$%^&* etc).`;
  }
  
  if (requireNumber && !/\d/.test(password)) {
    return `${fieldName} must contain at least 1 number.`;
  }
  
  if (requireUpperCase && !/[A-Z]/.test(password)) {
    return `${fieldName} must contain at least 1 uppercase letter.`;
  }
  
  return "";
}

export function validatePasswordMatch(password, confirmPassword, fieldName = "Passwords") {
  if (password !== confirmPassword) {
    return `${fieldName} do not match.`;
  }
  return "";
}

export function validateMoney(value, fieldName = "Amount", options = {}) {
  const { min = 0, max = Infinity } = options;
  const text = trimText(value);
  
  if (!text) return `${fieldName} is required.`;
  if (!patterns.money.test(text)) {
    return `${fieldName} must be a number with up to 2 decimal places (e.g., 99.99).`;
  }
  
  const number = Number(text);
  if (number < min) {
    return `${fieldName} must be greater than ${min}.`;
  }
  if (number > max) {
    return `${fieldName} must be ${max} or less.`;
  }
  
  return "";
}

export function validateWholeNumber(value, fieldName = "Number", options = {}) {
  const { min = 0, max = Infinity } = options;
  const text = trimText(value);
  
  if (!text) return `${fieldName} is required.`;
  if (!patterns.wholeNumber.test(text)) {
    return `${fieldName} must be a whole number (no decimals).`;
  }
  
  const number = Number(text);
  if (number < min) {
    return `${fieldName} must be at least ${min}.`;
  }
  if (number > max) {
    return `${fieldName} must be ${max} or less.`;
  }
  
  return "";
}

export function validatePhone(value, fieldName = "Phone number") {
  const digits = extractDigits(value);
  
  if (!digits) return `${fieldName} is required.`;
  if (!patterns.phone.test(digits)) {
    return `${fieldName} must contain 7 to 15 digits only (no special characters).`;
  }
  
  return "";
}

// Multi-field validators
export function validateAdminAccount(details) {
  const errors = [];
  
  const firstNameError = validateName(details.firstName, "First Name", { max: 20 });
  if (firstNameError) errors.push(firstNameError);
  
  const secondNameError = validateName(details.secondName, "Second Name", { max: 20 });
  if (secondNameError) errors.push(secondNameError);
  
  const emailError = validateEmail(details.email, "Email address");
  if (emailError) errors.push(emailError);
  
  const passwordError = validatePassword(details.password, "Password", {
    minLength: 6,
    requireSpecial: true,
    requireNumber: true
  });
  if (passwordError) errors.push(passwordError);
  
  return errors.length ? errors[0] : ""; // Return first error or empty string
}

export function validateInventoryProduct(details) {
  const errors = [];
  
  const nameError = validateName(details.name, "Product name", { required: true, max: 60 });
  if (nameError) errors.push(nameError);
  
  const priceError = validateMoney(details.price, "Price", { min: 0.01 });
  if (priceError) errors.push(priceError);
  
  const stockError = validateWholeNumber(details.stock, "Available stock", { min: 1 });
  if (stockError) errors.push(stockError);
  
  const detailsError = validateName(details.details, "Product details", { required: true, max: 500 });
  if (detailsError) errors.push(detailsError);
  
  return errors;
}

// Real-time validation feedback with visual indicators
export function setupFieldValidation(inputElement, validatorFunction, options = {}) {
  const { 
    errorClass = "input-error",
    feedbackElement = null,
    onValidationChange = null
  } = options;
  
  function validateAndShowFeedback() {
    const value = inputElement.value;
    const error = validatorFunction(value);
    
    inputElement.classList.toggle(errorClass, !!error);
    
    if (feedbackElement) {
      feedbackElement.textContent = error || "";
      feedbackElement.style.display = error ? "block" : "none";
    }
    
    if (onValidationChange) {
      onValidationChange(!error, error);
    }
  }
  
  inputElement.addEventListener("blur", validateAndShowFeedback);
  inputElement.addEventListener("input", validateAndShowFeedback);
  
  return validateAndShowFeedback;
}

// Create error message container for a field
export function createErrorDisplay(fieldName) {
  const container = document.createElement("div");
  container.className = "field-error-message";
  container.textContent = "";
  container.style.display = "none";
  container.style.color = "#d32f2f";
  container.style.fontSize = "0.875rem";
  container.style.marginTop = "4px";
  return container;
}

// Warn user about invalid input attempts
export function warnInvalidInput(fieldName, reason) {
  console.warn(`⚠️ Invalid input for ${fieldName}: ${reason}`);
  // Could also trigger a toast/notification system here
}
