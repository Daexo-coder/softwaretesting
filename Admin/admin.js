import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc
} from "firebase/firestore";
import { adminDb, customerDb, firebaseReady } from "./firebase.js";
import { ICT_CATEGORIES, formatMoney, normalizeCategory, slug } from "../firebase/catalog.js";
import {
  validateName,
  validateMoney,
  validateWholeNumber,
  normalizeSpaces,
  trimText,
  setupFieldValidation,
  createErrorDisplay
} from "./validations.js";

const SESSION_KEY = "ict-admin-session";

// List of available product photos
const PHOTO_FILES = [
  "A06s.jpg", "A25.jpg", "FIFA 24.jpg", "Printer-Photocopier-and-Scanner.jpg",
  "RAM.jpg", "antivirus.png", "camera.jpg", "camera1.jpg",
  "dell printer.jpg", "dell.jpg", "film cam.png", "flim camera.jpg",
  "hardrive - Copy (2).jpg", "hardrive - Copy (3).jpg", "hardrive - Copy.jpg",
  "hardrive.jpg", "headsets.jpg", "hp.jpg", "inkjet-printers.jpg",
  "keyboard..jpg", "laptop charger-hp.jpg", "mouse.jpg",
  "server.svg", "switch.svg", "thinkpad.jpg", "trackball mouse1.jpg",
  "trackmouse2.jpg", "web cam.jpg", "webcam.jpg",
  "wire less keyboad.jpg", "wired keyboard.jpg", "wired mouse.jpg",
  "wireless keyboard.png", "workstation.svg"
];

function photoRecord(fileName) {
  return {
    id: fileName,
    fileName,
    label: fileName.replace(/\.[^.]+$/, "").replaceAll("-", " ").replaceAll("_", " "),
    url: `/assets/inventory-photos/${fileName}`
  };
}

let inventoryPhotos = PHOTO_FILES.map(photoRecord);

async function refreshInventoryPhotos() {
  try {
    const response = await fetch("/api/inventory-photos");
    if (!response.ok) return;
    const files = await response.json();
    if (Array.isArray(files) && files.length) {
      inventoryPhotos = files.map(photoRecord);
    }
  } catch {
    // Static builds keep using the built-in photo list.
  }
}

const state = {
  inventory: [],
  productRatings: {},
  users: [],
  orders: [],
  orderItems: [],
  queries: []
};

const $ = (selector) => document.querySelector(selector);

function readSession() {
  try {
    return JSON.parse(sessionStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function notify(type, message) {
  const notice = $("#adminNotice");
  notice.hidden = false;
  notice.className = `auth-notice dashboard-notice ${type}`;
  notice.textContent = message;
  window.clearTimeout(notify.timer);
  notify.timer = window.setTimeout(() => {
    notice.hidden = true;
  }, 4500);
}

function statusClass(status) {
  if (/cancel|failed|reject/i.test(status || "")) return "danger";
  if (/pending|submitted|processing|tracking/i.test(status || "")) return "warn";
  return "";
}

async function readRows(db, name) {
  const snapshot = await getDocs(collection(db, name));
  return snapshot.docs.map((item) => {
    const data = item.data();
    return { ...data, docId: item.id, id: data.id || item.id };
  });
}

function selectedPhoto() {
  return inventoryPhotos.find((photo) => photo.id === $("#inventoryPhotoChoice").value) || null;
}

function productIdFor(name) {
  return slug(name).toUpperCase() || `PRODUCT-${Date.now()}`;
}

const plainTextPattern = /^[A-Za-z0-9 ]+$/;
const moneyPattern = /^\d+(\.\d{1,2})?$/;
const wholeNumberPattern = /^\d+$/;

function hasSpecialCharacters(value) {
  return !plainTextPattern.test(String(value || ""));
}

function resetInventoryForm(form) {
  form.reset();
  const photoChoice = $("#inventoryPhotoChoice");
  if (photoChoice) {
    photoChoice.value = "";
    photoChoice.selectedIndex = 0;
  }
  renderPhotoPreview();
  // Clear all validation error states
  form.querySelectorAll(".input-invalid").forEach((el) => el.classList.remove("input-invalid"));
  form.querySelectorAll(".field-error-message").forEach((el) => {
    el.textContent = "";
    el.style.display = "none";
  });
}

function validateInventoryForm({ name, priceRaw, stockRaw, details, category, photo }) {
  const errors = [];
  const trimmedName = normalizeSpaces(name);
  const trimmedDetails = normalizeSpaces(details).replace(/\s+/g, " ");
  const trimmedPrice = trimText(priceRaw);
  const trimmedStock = trimText(stockRaw);

  if (!ICT_CATEGORIES.includes(category)) {
    errors.push("Inventory class is invalid: choose one of the listed classes.");
  }

  if (!trimmedName) {
    errors.push("Product name is required.");
  } else {
    const nameError = validateName(trimmedName, "Product name", { max: 60 });
    if (nameError) errors.push(nameError);
  }

  if (!trimmedPrice) {
    errors.push("Price is required.");
  } else {
    const priceError = validateMoney(trimmedPrice, "Price", { min: 0.01 });
    if (priceError) errors.push(priceError);
  }

  if (!trimmedStock) {
    errors.push("Available stock is required.");
  } else {
    const stockError = validateWholeNumber(trimmedStock, "Available stock", { min: 1 });
    if (stockError) errors.push(stockError);
  }

  if (!trimmedDetails) {
    errors.push("Product details are required.");
  } else {
    const detailsError = validateName(trimmedDetails, "Product details", { max: 500 });
    if (detailsError) errors.push(detailsError);
  }

  if (!photo?.url) {
    errors.push("Product photo is required: select a valid photo.");
  }

  return {
    errors,
    value: {
      name: trimmedName,
      price: Number(trimmedPrice),
      stock: Number(trimmedStock),
      details: trimmedDetails,
      category
    }
  };
}

function normalizeInventory(item, index = 0) {
  const productId = item.productId || item.sku || productIdFor(item.name);
  const rating = state.productRatings[productId] || state.productRatings[item.sku] || state.productRatings[item.id] || {};
  return {
    ...item,
    id: item.id || item.docId || `inv-${Date.now()}-${index}`,
    productId,
    sku: item.sku || item.productId || productId,
    name: item.name || "ICT Product",
    category: normalizeCategory(item.category),
    price: Number(item.price || 0),
    stock: Number(item.stock || item.available || 0),
    loveCount: Number(rating.loveCount || item.loveCount || item.likes || 0),
    details: item.details || item.specs || item.description || "",
    specs: item.specs || item.details || item.description || "",
    description: item.description || item.details || item.specs || "",
    photoUrl: item.photoUrl || item.imageUrl || ""
  };
}

function normalizeOrder(order) {
  const items = state.orderItems.filter((item) => item.orderId === order.id || item.orderDocId === order.docId);
  return {
    ...order,
    customer: order.customer || order.customerName || order.delivery?.fullName || "Customer",
    location: order.customerLocation || order.delivery?.town || order.delivery?.district || "",
    address: order.customerAddress || order.delivery?.address || "",
    total: Number(order.total || order.amountPaid || 0),
    items: order.items?.length ? order.items : items
  };
}

function sortOrdersByDate(orders) {
  return [...orders].sort((a, b) => {
    const dateA = a.createdAt?.toDate?.() || new Date(a.createdAt);
    const dateB = b.createdAt?.toDate?.() || new Date(b.createdAt);
    return dateB.getTime() - dateA.getTime();
  });
}

function normalizeQuery(ticket) {
  return {
    ...ticket,
    id: ticket.id || ticket.docId,
    customer: ticket.anonymous ? "Anonymous" : ticket.customer || ticket.customerName || ticket.name || "Customer",
    contacts: ticket.anonymous ? "Anonymous" : ticket.contacts || ticket.phone || ticket.email || "Not supplied",
    message: ticket.message || ticket.title || "",
    status: ticket.status || "Submitted",
    response: ticket.response || ""
  };
}

function renderPhotoOptions() {
  $("#inventoryCategory").innerHTML = ICT_CATEGORIES.map((category) => `<option>${escapeHtml(category)}</option>`).join("");
  const photoChoice = $("#inventoryPhotoChoice");
  photoChoice.innerHTML = [
    `<option value="" disabled selected>Choose a photo or upload one</option>`,
    ...inventoryPhotos.map((photo) => `<option value="${escapeHtml(photo.id)}">${escapeHtml(photo.label)}</option>`)
  ].join("");
  if (!inventoryPhotos.some((photo) => photo.id === photoChoice.value)) {
    photoChoice.value = "";
    photoChoice.selectedIndex = 0;
  }
  renderPhotoPreview();
}

function renderPhotoPreview() {
  const photo = selectedPhoto();
  const preview = $("#inventoryPhotoPreview");
  preview.src = photo?.url || "";
  preview.hidden = !photo?.url;
}

async function photoDataUrl(photo) {
  const response = await fetch(photo.url);
  const blob = await response.blob();
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.addEventListener("load", () => resolve(reader.result));
    reader.addEventListener("error", reject);
    reader.readAsDataURL(blob);
  });
}

async function uploadInventoryPhoto(file) {
  if (!file) return null;
  const formData = new FormData();
  formData.append("photo", file);
  const response = await fetch("/api/upload-inventory-photo", {
    method: "POST",
    body: formData
  });
  if (!response.ok) {
    const message = await response.text();
    throw new Error(message || "Photo upload failed.");
  }
  return response.json();
}

async function handlePhotoUpload(event) {
  const file = event.target.files?.[0];
  if (!file) return;

  try {
    const uploaded = await uploadInventoryPhoto(file);
    if (!uploaded?.fileName || !uploaded?.url) {
      throw new Error("Upload response was invalid.");
    }
    const photo = {
      id: uploaded.fileName,
      fileName: uploaded.fileName,
      label: uploaded.fileName.replace(/\.[^.]+$/, "").replaceAll("-", " ").replaceAll("_", " "),
      url: uploaded.url
    };
    inventoryPhotos = [photo, ...inventoryPhotos.filter((item) => item.fileName !== photo.fileName)];
    renderPhotoOptions();
    $("#inventoryPhotoChoice").value = photo.id;
    renderPhotoPreview();
    notify("success", `Photo uploaded to Admin/assets/inventory-photos/${photo.fileName}`);
  } catch (error) {
    console.error(error);
    notify("error", `Photo upload failed: ${error.message}`);
  } finally {
    event.target.value = "";
  }
}

function renderStats() {
  $("#productCount").textContent = state.inventory.length;
  $("#orderCount").textContent = state.orders.length;
  $("#userCount").textContent = state.users.length;
  $("#queryCount").textContent = state.queries.length;
}

function normalizeUser(user) {
  return {
    ...user,
    id: user.id || user.docId,
    name: user.name || [user.firstName, user.secondName].filter(Boolean).join(" ") || "Customer",
    email: user.email || "Not recorded",
    role: user.role || user.accountType || "customer",
    source: user.source || "customer-app"
  };
}

function paidOrderIds() {
  return new Set(state.orders
    .filter((order) => !/cancel|failed|reject/i.test(order.status || ""))
    .map((order) => order.id || order.docId)
    .filter(Boolean));
}

function salesRows() {
  const activeOrders = paidOrderIds();
  const salesByProduct = new Map();

  const ordersWithEmbeddedItems = new Set(state.orders
    .filter((order) => order.items?.length)
    .flatMap((order) => [order.id, order.docId].filter(Boolean)));
  const fallbackOrderItems = state.orderItems.filter((item) => !ordersWithEmbeddedItems.has(item.orderId) && !ordersWithEmbeddedItems.has(item.orderDocId));
  const soldItems = [
    ...fallbackOrderItems,
    ...state.orders.flatMap((order) => (order.items || []).map((item) => ({
      ...item,
      orderId: order.id,
      orderDocId: order.docId
    })))
  ];

  soldItems.forEach((item) => {
    if (activeOrders.size && !activeOrders.has(item.orderId) && !activeOrders.has(item.orderDocId)) return;
    const key = item.productId || item.sku || item.name;
    const qty = Number(item.qty || 1);
    const price = Number(item.price || 0);
    const current = salesByProduct.get(key) || { sold: 0, total: 0 };
    current.sold += qty;
    current.total += qty * price;
    salesByProduct.set(key, current);
  });

  return state.inventory.map((item) => {
    const sales = salesByProduct.get(item.productId) || salesByProduct.get(item.sku) || salesByProduct.get(item.name) || { sold: 0, total: 0 };
    const stock = Number(item.stock || 0);
    return {
      ...item,
      sold: sales.sold,
      salesTotal: sales.total,
      remaining: Math.max(stock - sales.sold, 0)
    };
  });
}

function renderSales() {
  const rows = salesRows();
  const total = rows.reduce((sum, item) => sum + Number(item.salesTotal || 0), 0);
  $("#salesTotal").textContent = `Total sales: ${formatMoney(total)}`;
  $("#salesTable").innerHTML = rows.length ? rows.map((item) => `
    <tr>
      <td>
        <div class="asset-cell">
          <img class="inventory-thumb" src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.name)}" />
          <div><strong>${escapeHtml(item.name)}</strong><div class="row-meta">${escapeHtml(item.productId)}</div></div>
        </div>
      </td>
      <td>${escapeHtml(item.category)}</td>
      <td>${Number(item.stock || 0)}</td>
      <td>${Number(item.sold || 0)}</td>
      <td>${Number(item.remaining || 0)}</td>
      <td><span class="love-count">♥ ${Number(item.loveCount || 0)}</span></td>
      <td>${formatMoney(item.salesTotal)}</td>
    </tr>
  `).join("") : `<tr><td colspan="7">No products posted yet.</td></tr>`;
}

function renderInventory() {
  const search = ($("#inventorySearch").value || "").toLowerCase();
  const rows = state.inventory.filter((item) => [item.name, item.category, item.productId, item.details].join(" ").toLowerCase().includes(search));
  $("#inventoryTable").innerHTML = rows.length ? rows.map((item) => `
    <tr data-product-id="${escapeHtml(item.id)}">
      <td>
        <div class="asset-cell">
          <img class="inventory-thumb" src="${escapeHtml(item.photoUrl)}" alt="${escapeHtml(item.name)}" />
          <div><strong>${escapeHtml(item.name)}</strong><div class="row-meta">${escapeHtml(item.productId)}</div></div>
        </div>
        <div class="row-meta">${escapeHtml(item.details || "No details supplied")}</div>
      </td>
      <td>${escapeHtml(item.category)}</td>
      <td>${formatMoney(item.price)}</td>
      <td>${Number(item.stock || 0)}</td>
      <td><span class="love-count">♥ ${Number(item.loveCount || 0)}</span></td>
      <td class="action-cell">
        <button class="edit-btn" data-action="edit" data-product-id="${escapeHtml(item.id)}">Edit</button>
        <button class="delete-btn" data-action="delete" data-product-id="${escapeHtml(item.id)}">Delete</button>
      </td>
    </tr>
  `).join("") : `<tr><td colspan="6">No inventory posted yet.</td></tr>`;
  
  // Bind edit and delete buttons
  document.querySelectorAll(".edit-btn").forEach((btn) => {
    btn.addEventListener("click", () => editProduct(btn.dataset.productId));
  });
  document.querySelectorAll(".delete-btn").forEach((btn) => {
    btn.addEventListener("click", () => deleteProduct(btn.dataset.productId));
  });
  
  renderStats();
}

function orderProductNames(order) {
  return (order.items || []).map((item) => `${item.name || item.productId} x${item.qty || 1}`).join(", ") || "No items listed";
}

function renderOrders() {
  $("#orderBoard").replaceChildren(...(state.orders.length ? state.orders.map((raw) => {
    const order = normalizeOrder(raw);
    const row = document.createElement("article");
    row.className = "row-item";
    row.innerHTML = `
      <div class="row-topline">
        <div>
          <strong>${escapeHtml(order.id)}</strong>
          <div class="row-meta">${escapeHtml(order.customer)} - ${escapeHtml(order.location)} - ${escapeHtml(order.address)}</div>
        </div>
        <span class="status-pill ${statusClass(order.status)}">${escapeHtml(order.status || "Processing")}</span>
      </div>
      <div><strong>Products:</strong> ${escapeHtml(orderProductNames(order))}</div>
      <div><strong>Amount paid:</strong> ${formatMoney(order.total)}</div>
      <div class="order-actions">
        <select data-order-status="${escapeHtml(order.docId || order.id)}">
          ${["Processing", "Packed", "Shipped", "Delivered", "Cancelled"].map((status) => `<option ${status === order.status ? "selected" : ""}>${status}</option>`).join("")}
        </select>
        <button class="mini-action" data-save-order="${escapeHtml(order.docId || order.id)}">Update delivery</button>
      </div>
    `;
    return row;
  }) : [emptyRow("No orders yet", "Orders made from customer web and mobile apps will appear here.")]));

  document.querySelectorAll("[data-save-order]").forEach((button) => {
    button.addEventListener("click", async () => {
      const key = button.dataset.saveOrder;
      const order = state.orders.find((item) => (item.docId || item.id) === key);
      const status = document.querySelector(`[data-order-status="${CSS.escape(key)}"]`).value;
      if (!order) return;
      order.status = status;
      if (firebaseReady) await updateDoc(doc(customerDb, "orders", order.docId || order.id), { status, updatedAt: serverTimestamp() });
      renderOrders();
      notify("success", `Order updated: ${order.id} is now ${status}.`);
    });
  });
  renderStats();
}

function renderUsers() {
  const search = ($("#userSearch")?.value || "").toLowerCase();
  const rows = state.users.filter((user) => [user.name, user.email, user.role, user.source].join(" ").toLowerCase().includes(search));
  $("#usersTable").innerHTML = rows.length ? rows.map((user) => `
    <tr data-user-id="${escapeHtml(user.docId || user.id)}">
      <td>
        <strong>${escapeHtml(user.name)}</strong>
        <div class="row-meta">${escapeHtml(user.id || user.docId)}</div>
      </td>
      <td>${escapeHtml(user.email)}</td>
      <td><span class="status-pill">${escapeHtml(user.role)}</span></td>
      <td>${escapeHtml(user.source)}</td>
      <td class="action-cell">
        <button class="delete-btn" data-delete-user="${escapeHtml(user.docId || user.id)}">Delete</button>
      </td>
    </tr>
  `).join("") : `<tr><td colspan="5">No customer accounts found.</td></tr>`;

  document.querySelectorAll("[data-delete-user]").forEach((button) => {
    button.addEventListener("click", () => deleteCustomer(button.dataset.deleteUser));
  });

  renderStats();
}

function renderQueries() {
  $("#queryBoard").replaceChildren(...(state.queries.length ? state.queries.map((raw) => {
    const query = normalizeQuery(raw);
    const row = document.createElement("article");
    row.className = "row-item";
    row.innerHTML = `
      <div class="row-topline">
        <div>
          <strong>${escapeHtml(query.customer)}</strong>
          <div class="row-meta">${escapeHtml(query.contacts)} - ${escapeHtml(query.requestType || "Question")}</div>
        </div>
        <span class="status-pill ${statusClass(query.status)}">${escapeHtml(query.status)}</span>
      </div>
      <div>${escapeHtml(query.message)}</div>
      ${query.response ? `<div class="row-meta">Admin response: ${escapeHtml(query.response)}</div>` : ""}
      <div class="support-actions">
        <textarea data-query-response="${escapeHtml(query.docId || query.id)}" placeholder="Respond to customer">${escapeHtml(query.response)}</textarea>
        <button class="mini-action" data-send-query="${escapeHtml(query.docId || query.id)}">Send response</button>
      </div>
    `;
    return row;
  }) : [emptyRow("No customer queries yet", "Complaints, questions, and delivery tracking messages will appear here.")]));

  document.querySelectorAll("[data-send-query]").forEach((button) => {
    button.addEventListener("click", async () => {
      const key = button.dataset.sendQuery;
      const query = state.queries.find((item) => (item.docId || item.id) === key);
      const response = document.querySelector(`[data-query-response="${CSS.escape(key)}"]`).value.trim();
      if (!query || !response) {
        notify("error", "Response not sent: type a reply first.");
        return;
      }
      Object.assign(query, { response, status: "Responded" });
      if (firebaseReady) await updateDoc(doc(customerDb, "tickets", query.docId || query.id), { response, status: "Responded", respondedAt: serverTimestamp() });
      renderQueries();
      notify("success", "Response sent: customer query updated.");
    });
  });
  renderStats();
}

function emptyRow(title, meta) {
  const row = document.createElement("article");
  row.className = "row-item";
  row.innerHTML = `<strong>${escapeHtml(title)}</strong><span class="row-meta">${escapeHtml(meta)}</span>`;
  return row;
}

async function deleteProduct(productId) {
  if (!confirm("Are you sure you want to delete this product? This action cannot be undone.")) {
    return;
  }

  try {
    const product = state.inventory.find((item) => item.id === productId);
    if (!product) {
      notify("error", "Product not found.");
      return;
    }

    if (firebaseReady) {
      await deleteDoc(doc(adminDb, "inventoryItems", productId));
      await deleteDoc(doc(customerDb, "inventoryItems", productId));
    }

    state.inventory = state.inventory.filter((item) => item.id !== productId);
    renderInventory();
    notify("success", "Product deleted successfully.");
  } catch (error) {
    console.error(error);
    notify("error", `Failed to delete product: ${error.message}`);
  }
}

async function deleteCustomer(userId) {
  if (!confirm("Are you sure you want to delete this customer profile?")) {
    return;
  }

  try {
    const user = state.users.find((item) => (item.docId || item.id) === userId);
    if (!user) {
      notify("error", "Customer profile not found.");
      return;
    }

    if (firebaseReady) {
      await deleteDoc(doc(customerDb, "customerProfiles", user.docId || user.id));
    }

    state.users = state.users.filter((item) => (item.docId || item.id) !== userId);
    renderUsers();
    notify("success", "Customer profile deleted.");
  } catch (error) {
    console.error(error);
    notify("error", `Customer profile could not be deleted: ${error.message}`);
  }
}

function editProduct(productId) {
  const product = state.inventory.find((item) => item.id === productId);
  if (!product) {
    notify("error", "Product not found.");
    return;
  }

  // Populate form with product data
  $("#inventoryName").value = product.name;
  $("#inventoryPrice").value = product.price;
  $("#inventoryStock").value = product.stock;
  $("#inventoryDetails").value = product.details;
  $("#inventoryCategory").value = product.category;
  $("#editingProductId").value = productId;
  
  // Update photo choice if available
  const photoOption = inventoryPhotos.find((p) => p.fileName === product.sourcePhoto);
  if (photoOption) {
    $("#inventoryPhotoChoice").value = photoOption.id;
  }
  renderPhotoPreview();

  // Update form UI
  const submitBtn = $("#submitInventoryBtn");
  const cancelBtn = $("#cancelEditBtn");
  submitBtn.innerHTML = '<span class="button-icon">U</span>Update product';
  cancelBtn.hidden = false;

  // Scroll to form
  document.getElementById("inventoryForm").scrollIntoView({ behavior: "smooth" });
}

function cancelEditProduct() {
  $("#editingProductId").value = "";
  resetInventoryForm($("#inventoryForm"));
  
  const submitBtn = $("#submitInventoryBtn");
  const cancelBtn = $("#cancelEditBtn");
  submitBtn.innerHTML = '<span class="button-icon">P</span>Post product';
  cancelBtn.hidden = true;
}

async function postInventory(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const submitBtn = form.querySelector("[type='submit']");
  const editingId = $("#editingProductId").value;
  const isEditing = !!editingId;
  
  const name = $("#inventoryName").value;
  const priceRaw = $("#inventoryPrice").value;
  const stockRaw = $("#inventoryStock").value;
  const details = $("#inventoryDetails").value;
  const category = normalizeCategory($("#inventoryCategory").value);
  const photo = selectedPhoto();
  const validation = validateInventoryForm({ name, priceRaw, stockRaw, details, category, photo });

  if (validation.errors.length) {
    notify("error", `Product not ${isEditing ? "updated" : "posted"}: ${validation.errors.join(" ")}`);
    return;
  }

  const { value } = validation;

  if (submitBtn) submitBtn.setAttribute("data-loading", "true");
  try {
    const imageUrl = await photoDataUrl(photo);
    
    if (isEditing) {
      // Update existing product
      const existingProduct = state.inventory.find((item) => item.id === editingId);
      if (!existingProduct) {
        notify("error", "Product not found for update.");
        return;
      }

      const updatedItem = {
        ...existingProduct,
        name: value.name,
        category: value.category,
        details: value.details,
        specs: value.details,
        description: value.details,
        price: value.price,
        stock: value.stock,
        photoUrl: imageUrl,
        imageUrl,
        sourcePhoto: photo.fileName
      };

      if (firebaseReady) {
        await setDoc(doc(adminDb, "inventoryItems", editingId), { ...updatedItem, updatedAt: serverTimestamp() }, { merge: true });
        await setDoc(doc(customerDb, "inventoryItems", editingId), { ...updatedItem, updatedAt: serverTimestamp() }, { merge: true });
      }

      // Update in state
      const index = state.inventory.findIndex((item) => item.id === editingId);
      if (index >= 0) {
        state.inventory[index] = updatedItem;
      }

      cancelEditProduct();
      renderInventory();

      try {
        if (!firebaseReady) {
          notify("success", "Product updated locally. Firebase is not connected.");
          return;
        }

        // Update catalog
        const productId = existingProduct.productId;
        await setDoc(doc(customerDb, "catalogProducts", productId), {
          id: productId,
          productId,
          sku: productId,
          name: value.name,
          category: value.category,
          details: value.details,
          specs: value.details,
          description: value.details,
          specifications: {
            Details: value.details
          },
          price: value.price,
          stock: value.stock,
          imageUrl,
          photoUrl: imageUrl,
          sourcePhoto: photo.fileName,
          updatedAt: serverTimestamp()
        }, { merge: true });
        notify("success", "Product updated successfully.");
      } catch (catalogError) {
        console.error(catalogError);
        notify("warn", "Product updated, but customer catalog sync failed. Refresh or try updating the catalog again.");
      }
    } else {
      // Create new product
      const productId = productIdFor(value.name);
      const item = {
        id: `inv-${slug(value.name)}-${Date.now()}`,
        productId,
        sku: productId,
        name: value.name,
        category: value.category,
        details: value.details,
        specs: value.details,
        description: value.details,
        price: value.price,
        stock: value.stock,
        photoUrl: imageUrl,
        imageUrl,
        sourcePhoto: photo.fileName,
        status: "Available"
      };

      if (firebaseReady) {
        await setDoc(doc(adminDb, "inventoryItems", item.id), { ...item, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
        await setDoc(doc(customerDb, "inventoryItems", item.id), { ...item, createdAt: serverTimestamp(), updatedAt: serverTimestamp() }, { merge: true });
      }

      state.inventory.unshift(item);
      resetInventoryForm(form);
      renderInventory();

      try {
        if (!firebaseReady) {
          notify("success", "Product posted locally. Firebase is not connected.");
          return;
        }

        await setDoc(doc(customerDb, "catalogProducts", productId), {
          id: productId,
          productId,
          sku: productId,
          name: value.name,
          category: value.category,
          details: value.details,
          specs: value.details,
          description: value.details,
          specifications: {
            Details: value.details
          },
          price: value.price,
          stock: value.stock,
          availability: "Available",
          condition: "New",
          imageUrl,
          photoUrl: imageUrl,
          sourcePhoto: photo.fileName,
          updatedAt: serverTimestamp()
        }, { merge: true });
        notify("success", "Product posted successfully.");
      } catch (catalogError) {
        console.error(catalogError);
        notify("warn", "Product posted, but customer catalog sync failed. Refresh or try updating the catalog again.");
      }
    }
  } catch (error) {
    console.error(error);
    notify("error", `Product not ${isEditing ? "updated" : "posted"}: ${error.message || "could not be saved. Please try again."}`);
  } finally {
    if (submitBtn) submitBtn.removeAttribute("data-loading");
  }
}

function bindNavigation() {
  document.querySelectorAll("[data-view]").forEach((button) => {
    button.addEventListener("click", () => {
      document.querySelectorAll("[data-view]").forEach((item) => item.classList.remove("active"));
      document.querySelectorAll(".view").forEach((view) => view.classList.remove("active"));
      button.classList.add("active");
      $(`#${button.dataset.view}`).classList.add("active");
      $("#viewTitle").textContent = button.textContent.replace(/^\d+\s*/, "").trim();
    });
  });
}

async function loadData() {
  state.inventory = [];
  state.users = [];

  if (!firebaseReady) {
    renderAll();
    notify("success", "Dashboard ready.");
    return;
  }

  try {
    const [adminInventory, customerInventory, productRatings, customerProfiles, orders, orderItems, queries] = await Promise.all([
      readRows(adminDb, "inventoryItems"),
      readRows(customerDb, "inventoryItems"),
      readRows(customerDb, "productRatings"),
      readRows(customerDb, "customerProfiles"),
      readRows(customerDb, "orders"),
      readRows(customerDb, "orderItems"),
      readRows(customerDb, "tickets")
    ]);
    state.productRatings = Object.fromEntries(productRatings.map((rating) => [
      rating.productId || rating.id || rating.docId,
      { loveCount: Number(rating.loveCount || 0) }
    ]));
    const inventorySource = adminInventory.length ? adminInventory : customerInventory;
    state.inventory = inventorySource.map(normalizeInventory);
    state.users = customerProfiles.map(normalizeUser);
    state.orderItems = orderItems;
    state.orders = sortOrdersByDate(orders.map(normalizeOrder));
    state.queries = queries.map(normalizeQuery);
    renderAll();
    
    // Set up real-time listeners for live updates
    if (firebaseReady) {
      // Real-time listener for product ratings (likes)
      onSnapshot(collection(customerDb, "productRatings"), (snapshot) => {
        state.productRatings = Object.fromEntries(snapshot.docs.map((doc) => [
          doc.data().productId || doc.id,
          { loveCount: Number(doc.data().loveCount || 0) }
        ]));
        renderSales();
        renderStats();
      });
      
      // Real-time listener for orders
      onSnapshot(collection(customerDb, "orders"), (snapshot) => {
        state.orders = sortOrdersByDate(snapshot.docs.map((doc) => normalizeOrder({ ...doc.data(), docId: doc.id })));
        renderOrders();
        renderStats();
      });
      
      // Real-time listener for order items
      onSnapshot(collection(customerDb, "orderItems"), (snapshot) => {
        state.orderItems = snapshot.docs.map((doc) => ({ ...doc.data(), docId: doc.id }));
        renderOrders();
        renderSales();
        renderStats();
      });
      
      // Real-time listener for customer complaints and queries
      onSnapshot(collection(customerDb, "tickets"), (snapshot) => {
        state.queries = snapshot.docs.map((doc) => normalizeQuery({ ...doc.data(), docId: doc.id }));
        renderQueries();
        renderStats();
      });
    }
  } catch (error) {
    console.error(error);
    renderAll();
    notify("error", "Dashboard data could not be refreshed.");
  }
}

async function syncOrders() {
  if (!firebaseReady) {
    notify("error", "Firebase is not connected.");
    return;
  }
  
  const syncBtn = $("#syncOrdersBtn");
  const originalText = syncBtn.textContent;
  syncBtn.textContent = "Syncing...";
  syncBtn.disabled = true;
  
  try {
    const [orders, orderItems] = await Promise.all([
      readRows(customerDb, "orders"),
      readRows(customerDb, "orderItems")
    ]);
    
    state.orderItems = orderItems;
    state.orders = sortOrdersByDate(orders.map(normalizeOrder));
    renderOrders();
    renderStats();
    
    notify("success", `Synced ${orders.length} orders from Firebase.`);
  } catch (error) {
    console.error("Sync error:", error);
    notify("error", "Could not sync orders. Check console for details.");
  } finally {
    syncBtn.textContent = originalText;
    syncBtn.disabled = false;
  }
}

function renderAll() {
  renderInventory();
  renderUsers();
  renderOrders();
  renderQueries();
  renderSales();
  renderStats();
}

async function init() {
  if (!readSession()) {
    window.location.replace("login.html");
    return;
  }
  bindNavigation();
  await refreshInventoryPhotos();
  renderPhotoOptions();
  
  // Setup real-time validation for inventory form fields
  const inventoryNameInput = $("#inventoryName");
  const inventoryPriceInput = $("#inventoryPrice");
  const inventoryStockInput = $("#inventoryStock");
  const inventoryDetailsInput = $("#inventoryDetails");
  
  if (inventoryNameInput) {
    const nameErrorDiv = createErrorDisplay("Product name");
    inventoryNameInput.parentNode.appendChild(nameErrorDiv);
    setupFieldValidation(inventoryNameInput, (value) => validateName(value, "Product name", { max: 60 }), {
      feedbackElement: nameErrorDiv,
      errorClass: "input-invalid"
    });
  }
  
  if (inventoryPriceInput) {
    const priceErrorDiv = createErrorDisplay("Price");
    inventoryPriceInput.parentNode.appendChild(priceErrorDiv);
    setupFieldValidation(inventoryPriceInput, (value) => validateMoney(value, "Price", { min: 0.01 }), {
      feedbackElement: priceErrorDiv,
      errorClass: "input-invalid"
    });
  }
  
  if (inventoryStockInput) {
    const stockErrorDiv = createErrorDisplay("Available stock");
    inventoryStockInput.parentNode.appendChild(stockErrorDiv);
    setupFieldValidation(inventoryStockInput, (value) => validateWholeNumber(value, "Available stock", { min: 1 }), {
      feedbackElement: stockErrorDiv,
      errorClass: "input-invalid"
    });
  }
  
  if (inventoryDetailsInput) {
    const detailsErrorDiv = createErrorDisplay("Product details");
    inventoryDetailsInput.parentNode.appendChild(detailsErrorDiv);
    setupFieldValidation(inventoryDetailsInput, (value) => validateName(value, "Product details", { max: 500 }), {
      feedbackElement: detailsErrorDiv,
      errorClass: "input-invalid"
    });
  }
  
  $("#inventoryPhotoChoice").addEventListener("change", renderPhotoPreview);
  $("#inventoryPhotoUpload").addEventListener("change", handlePhotoUpload);
  $("#inventorySearch").addEventListener("input", renderInventory);
  $("#userSearch")?.addEventListener("input", renderUsers);
  $("#inventoryForm").addEventListener("submit", postInventory);
  $("#cancelEditBtn").addEventListener("click", cancelEditProduct);
  $("#syncOrdersBtn").addEventListener("click", syncOrders);
  $("#adminLogout").addEventListener("click", () => {
    sessionStorage.removeItem(SESSION_KEY);
    window.location.href = "login.html";
  });
  loadData();
}

init();
