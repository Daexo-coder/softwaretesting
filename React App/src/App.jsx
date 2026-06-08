import React, { useEffect, useMemo, useState } from "react";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc
} from "firebase/firestore";
import workbench from "./assets/workbench.svg";
import { customerDb, firebaseReady } from "./firebase.js";
import {
  ICT_CATEGORIES,
  PRODUCT_CONDITIONS,
  formatMoney,
  matchesProduct,
  mergeCatalogAndInventory,
  sortProducts
} from "../../firebase/catalog.js";

const SESSION_KEY = "ict-customer-session";
const DEFAULT_CUSTOMER = {
  id: "customer-prime-logistics",
  firstName: "Prime",
  secondName: "Logistics",
  email: "customer@company.test"
};

const DEFAULT_PRODUCT_IDS = new Set(["LT-T14", "SV-R350", "SW-48P", "WK-CTO", "HP-ELITE-MINI", "HP-ELITE-840", "SAM-A15", "UBQ-48P", "DEMO-LAPTOP"]);
const INITIAL_FILTERS = {
  search: "",
  category: "all",
  brand: "all",
  availability: "all",
  condition: "all",
  priceMin: "",
  priceMax: "",
  sort: "newest"
};

function checkoutDefaults(customer) {
  return {
    fullName: customerName(customer),
    phone: "",
    district: "Maseru",
    town: "",
    address: "",
    deliveryOption: "Delivery",
    pickupPoint: "Maseru Mall",
    paymentMethod: "M-Pesa",
    paymentAmount: "",
    paymentMerchant: "",
    paymentTransactionId: "",
    bankCardNumber: "",
    bankCvv: ""
  };
}

function Icon({ name }) {
  const paths = {
    products: <path d="M7 7V5.5A4.5 4.5 0 0 1 16 5.5V7h3l1 14H4L5 7h2Zm2 0h7V5.5a3.5 3.5 0 0 0-7 0V7Zm0 3v2h2v-2H9Zm5 0v2h2v-2h-2Z" />,
    cart: <path d="M7 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm10 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM4 4h2l2.2 10.5A2 2 0 0 0 10.1 16H18v-2h-7.8l-.4-2H18.8L21 6H7.2L6.8 4H4Z" />,
    checkout: <path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3Zm3 5h6V6H9v2Zm0 4h6v-2H9v2Zm0 4h4v-2H9v2Z" />,
    orders: <path d="M5 4h14v3H5V4Zm0 5h14v11H5V9Zm3 3v2h8v-2H8Zm0 4v2h5v-2H8Z" />,
    account: <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0h-2a5 5 0 0 0-10 0H5Z" />,
    logout: <path d="M5 4h8v2H7v12h6v2H5V4Zm10.5 3.5L20 12l-4.5 4.5-1.4-1.4 2.1-2.1H10v-2h6.2l-2.1-2.1 1.4-1.4Z" />,
    plus: <path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6V5Z" />,
    search: <path d="M10 4a6 6 0 1 0 3.65 10.76l4.3 4.29 1.41-1.41-4.29-4.3A6 6 0 0 0 10 4Zm0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8Z" />,
    heart: <path d="M12 21s-7-4.35-9.3-8.57C.66 8.68 2.63 5 6.15 5c2.04 0 3.28 1.08 3.85 2.05C10.57 6.08 11.81 5 13.85 5c3.52 0 5.49 3.68 3.45 7.43C17 16.65 12 21 12 21Zm0-2.44c2.18-1.52 5.05-4.36 6-6.52 1.35-2.47.26-5.04-2.15-5.04-1.88 0-2.84 1.43-3.03 1.76h-1.64C10.99 8.43 10.03 7 8.15 7c-2.41 0-3.5 2.57-2.15 5.04.95 2.16 3.82 5 6 6.52Z" />,
    refresh: <path d="M17.65 6.35A8 8 0 1 0 20 12h-2a6 6 0 1 1-1.76-4.24L13 11h8V3l-3.35 3.35Z" />,
    moon: <path d="M20 15.31A7.5 7.5 0 0 1 8.69 4a8 8 0 1 0 11.31 11.31Z" />,
    sun: <path d="M11 2h2v3h-2V2Zm0 17h2v3h-2v-3ZM2 11h3v2H2v-2Zm17 0h3v2h-3v-2ZM4.22 5.64l1.42-1.42 2.12 2.12-1.42 1.42-2.12-2.12Zm12.02 12.02 1.42-1.42 2.12 2.12-1.42 1.42-2.12-2.12Zm0-11.32 2.12-2.12 1.42 1.42-2.12 2.12-1.42-1.42ZM4.22 18.36l2.12-2.12 1.42 1.42-2.12 2.12-1.42-1.42ZM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10Z" />
  };

  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}

function FilterChip({ active, children, onClick }) {
  return (
    <button className={active ? "filterChip active" : "filterChip"} type="button" onClick={onClick}>
      {children}
    </button>
  );
}

function FilterGroup({ label, children }) {
  return (
    <div className="filterGroup">
      <span className="filterLabel">{label}</span>
      <div className="filterChips">{children}</div>
    </div>
  );
}

function readSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY) || "null");
  } catch {
    return null;
  }
}

function customerName(customer) {
  return [customer?.firstName, customer?.secondName].filter(Boolean).join(" ") || customer?.name || "Customer";
}

function orderDate(order) {
  const value = order.createdAt;
  if (value?.toDate) return value.toDate().toLocaleDateString();
  if (typeof value?.seconds === "number") return new Date(value.seconds * 1000).toLocaleDateString();
  return new Date(value || Date.now()).toLocaleDateString();
}

function specEntries(product) {
  const entries = Object.entries(product.specifications || {})
    .filter(([, value]) => value != null && String(value).trim() && !/^n\/?a$/i.test(String(value).trim()));
  if (entries.length) return entries;
  return [["Details", product.details || product.specs || product.description || "ICT product"]];
}

function productCardDetails(product) {
  return [
    ["Brand", product.brand],
    ...specEntries(product),
    ["Stock", product.stock > 0 ? "Available" : "Out of stock"]
  ].filter(([, value]) => value != null && String(value).trim() && !/^n\/?a$/i.test(String(value).trim()));
}

function sameCartItem(entry, item) {
  return item.docId ? entry.docId === item.docId : entry.sku === item.sku;
}

function App() {
  const [active, setActive] = useState("products");
  const [customer, setCustomer] = useState(readSession() || DEFAULT_CUSTOMER);
  const [products, setProducts] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [cart, setCart] = useState([]);
  const [orders, setOrders] = useState([]);
  const [filters, setFilters] = useState(INITIAL_FILTERS);
  const [checkout, setCheckout] = useState(checkoutDefaults(customer));
  const [checkoutFieldErrors, setCheckoutFieldErrors] = useState({});
  const [tickets, setTickets] = useState([]);
  const [query, setQuery] = useState({
    requestType: "Question",
    message: "",
    contacts: "",
    anonymous: false
  });
  const [checkoutNotice, setCheckoutNotice] = useState("Cart ready");
  const [receipt, setReceipt] = useState(null);

  const brands = useMemo(() => [...new Set(products.map((product) => product.brand).filter(Boolean))].sort(), [products]);
  const filteredProducts = useMemo(() => {
    return sortProducts(products.filter((product) => matchesProduct(product, filters)), filters.sort);
  }, [products, filters]);
  const visibleBrands = brands.slice(0, 9);
  const detailProduct = selectedProduct || filteredProducts[0] || products[0];
  const cartTotal = useMemo(() => cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 1), 0), [cart]);

  useEffect(() => {
    if (active === "checkout" && checkout.paymentAmount === "") {
      setCheckout((current) => ({ ...current, paymentAmount: cartTotal ? String(cartTotal) : "" }));
    }
  }, [active, cartTotal, checkout.paymentAmount]);

  useEffect(() => {
    const session = readSession();
    if (!session) {
      window.location.href = "customer-login.html";
      return;
    }

    setCustomer(session);
    setCheckout(checkoutDefaults(session));
  }, []);

  useEffect(() => {
    let mounted = true;

    async function readRows(name) {
      const snapshot = await getDocs(collection(customerDb, name));
      return snapshot.docs.map((item) => {
        const data = item.data();
        return { ...data, docId: item.id, id: data.id || item.id };
      });
    }

    async function loadCustomerData() {
      if (!firebaseReady) {
        return;
      }

      try {
        const session = readSession() || DEFAULT_CUSTOMER;
        const [catalogRows, inventoryRows, cartRows, orderRows, orderItemRows, ticketRows] = await Promise.all([
          readRows("catalogProducts"),
          readRows("inventoryItems"),
          readRows("cartItems"),
          readRows("orders"),
          readRows("orderItems"),
          readRows("tickets")
        ]);

        if (!mounted) return;

        const merged = mergeCatalogAndInventory(catalogRows, inventoryRows)
          .filter((product) => !DEFAULT_PRODUCT_IDS.has(product.productId) && !DEFAULT_PRODUCT_IDS.has(product.sku));
        if (merged.length) setProducts(merged);

        setCart(cartRows.filter((item) => item.customerId === session.id));
        setOrders(orderRows
          .filter((order) => !order.customerId || order.customerId === session.id)
          .map((order) => ({
            ...order,
            items: order.items || orderItemRows.filter((item) => item.orderId === order.id || item.orderDocId === order.docId)
          })));
        setTickets(ticketRows.filter((ticket) => !ticket.customerId || ticket.customerId === session.id));
      } catch (error) {
        console.error(error);
      }
    }

    loadCustomerData();

    return () => {
      mounted = false;
    };
  }, []);

  function updateFilter(key, value) {
    setFilters((current) => ({ ...current, [key]: value }));
  }

  async function addProductToCart(product) {
    const existing = cart.find((item) => item.sku === product.sku);
    if (existing) {
      await updateCartQuantity(existing, Number(existing.qty || 1) + 1);
      setCheckoutNotice(`${product.name} quantity updated`);
      setFilters(INITIAL_FILTERS);
      setSelectedProduct(null);
      setActive("cart");
      return;
    }

    const item = {
      customerId: customer.id,
      sku: product.sku,
      productId: product.productId || product.id,
      name: product.name,
      brand: product.brand,
      category: product.category,
      imageUrl: product.imageUrl,
      qty: 1,
      price: Number(product.price || 0)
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
      setCheckoutNotice(`${product.name} added to cart. Confirm your order to save it.`);
    }

    setCart((items) => [...items, item]);
    if (item.docId || !firebaseReady) setCheckoutNotice(`${product.name} added to cart`);
    setFilters(INITIAL_FILTERS);
    setSelectedProduct(null);
    setActive("cart");
  }

  async function updateCartQuantity(item, qty) {
    const nextQty = Math.max(1, Number(qty) || 1);
    setCart((items) => items.map((entry) => sameCartItem(entry, item) ? { ...entry, qty: nextQty } : entry));
    try {
      if (firebaseReady && item.docId) {
        await updateDoc(doc(customerDb, "cartItems", item.docId), {
          qty: nextQty,
          updatedAt: serverTimestamp()
        });
      }
    } catch (error) {
      console.error(error);
      setCheckoutNotice("Quantity updated. Confirm your order to save the final cart.");
    }
  }

  async function removeCartItem(item) {
    setCart((items) => items.filter((entry) => !sameCartItem(entry, item)));
    if (firebaseReady && item.docId) {
      await deleteDoc(doc(customerDb, "cartItems", item.docId));
    }
  }

  async function checkoutCart() {
    setCheckoutNotice("Validating order...");
    if (!cart.length) {
      setCheckoutNotice("Cart is empty");
      return;
    }

    const fieldErrors = {};
    const fullNameTrimmed = checkout.fullName.trim();
    const phoneTrimmed = checkout.phone.trim();
    const districtTrimmed = checkout.district.trim();
    const townTrimmed = checkout.town.trim();
    const addressTrimmed = checkout.address.trim();
    const pickupPointTrimmed = checkout.pickupPoint.trim();
    const paymentAmountTrimmed = checkout.paymentAmount.toString().trim();

    if (!fullNameTrimmed) {
      fieldErrors.fullName = "Full name is required.";
    } else if (!/^[A-Za-z0-9 ]+$/.test(fullNameTrimmed)) {
      fieldErrors.fullName = "Full name must contain only letters, numbers, and spaces.";
    } else if (fullNameTrimmed.length > 60) {
      fieldErrors.fullName = "Full name must be 60 characters or fewer.";
    }

    const phoneDigits = phoneTrimmed.replace(/\D/g, "");
    if (!phoneDigits) {
      fieldErrors.phone = "Phone number is required.";
    } else if (!/^\d{7,15}$/.test(phoneDigits)) {
      fieldErrors.phone = "Phone number must contain 7 to 15 digits only (no special characters).";
    }

    if (!districtTrimmed) {
      fieldErrors.district = "District is required.";
    } else if (!/^[A-Za-z0-9 ]+$/.test(districtTrimmed)) {
      fieldErrors.district = "District must contain only letters, numbers, and spaces.";
    } else if (districtTrimmed.length > 40) {
      fieldErrors.district = "District must be 40 characters or fewer.";
    }

    if (townTrimmed && !/^[A-Za-z0-9 ]+$/.test(townTrimmed)) {
      fieldErrors.town = "Town must contain only letters, numbers, and spaces.";
    }
    if (townTrimmed && townTrimmed.length > 40) {
      fieldErrors.town = "Town must be 40 characters or fewer.";
    }

    if (checkout.deliveryOption === "Pickup") {
      if (!pickupPointTrimmed) {
        fieldErrors.pickupPoint = "Pickup point is required for pickup orders.";
      } else if (!/^[A-Za-z0-9 ]+$/.test(pickupPointTrimmed)) {
        fieldErrors.pickupPoint = "Pickup point must contain only letters, numbers, and spaces.";
      } else if (pickupPointTrimmed.length > 60) {
        fieldErrors.pickupPoint = "Pickup point must be 60 characters or fewer.";
      }
    } else {
      if (!addressTrimmed) {
        fieldErrors.address = "Address is required.";
      } else if (!/^[A-Za-z0-9 ]+$/.test(addressTrimmed)) {
        fieldErrors.address = "Address must contain only letters, numbers, and spaces.";
      } else if (addressTrimmed.length > 120) {
        fieldErrors.address = "Address must be 120 characters or fewer.";
      }
    }

    if (!paymentAmountTrimmed) {
      fieldErrors.paymentAmount = "Payment amount is required.";
    } else if (!/^\d+(\.\d{1,2})?$/.test(paymentAmountTrimmed)) {
      fieldErrors.paymentAmount = "Payment amount must be a number with up to 2 decimal places (e.g., 99.99).";
    } else if (Number(paymentAmountTrimmed) !== cartTotal) {
      fieldErrors.paymentAmount = `Payment amount must equal the cart total of ${formatMoney(cartTotal)}.`;
    }

    if (checkout.paymentMethod === "Bank Card") {
      const cardNumberText = checkout.bankCardNumber.replace(/\s+/g, "");
      if (!cardNumberText) {
        fieldErrors.bankCardNumber = "Card number is required for Bank Card payments.";
      } else if (!/^\d{12,19}$/.test(cardNumberText)) {
        fieldErrors.bankCardNumber = "Card number must contain 12 to 19 digits.";
      }
      if (!checkout.bankCvv) {
        fieldErrors.bankCvv = "CVV is required for Bank Card payments.";
      } else if (!/^\d{3,4}$/.test(checkout.bankCvv)) {
        fieldErrors.bankCvv = "CVV must be 3 or 4 digits.";
      }
    } else {
      if (!checkout.paymentMerchant.trim()) {
        fieldErrors.paymentMerchant = "Merchant name is required for this payment method.";
      } else if (!/^[A-Za-z0-9 ]+$/.test(checkout.paymentMerchant.trim())) {
        fieldErrors.paymentMerchant = "Merchant name must contain only letters, numbers, and spaces.";
      } else if (checkout.paymentMerchant.trim().length > 60) {
        fieldErrors.paymentMerchant = "Merchant name must be 60 characters or fewer.";
      }
      if (!checkout.paymentTransactionId.trim()) {
        fieldErrors.paymentTransactionId = "Transaction ID is required for this payment method.";
      } else if (!/^[A-Za-z0-9-]+$/.test(checkout.paymentTransactionId.trim())) {
        fieldErrors.paymentTransactionId = "Transaction ID must contain only letters, numbers, or hyphens.";
      }
    }

    if (Object.keys(fieldErrors).length > 0) {
      setCheckoutFieldErrors(fieldErrors);
      setCheckoutNotice(`Order not completed: ${Object.values(fieldErrors)[0]}`);
      return;
    }
    setCheckoutFieldErrors({});

    const delivery = {
      ...checkout,
      fullName: fullNameTrimmed || customerName(customer),
      phone: phoneDigits,
      district: districtTrimmed || "Maseru",
      town: townTrimmed || "Not supplied",
      address: addressTrimmed || "Not supplied",
      paymentMethod: checkout.paymentMethod || "M-Pesa",
      paymentAmount: cartTotal,
      paymentMerchant: checkout.paymentMerchant,
      paymentTransactionId: checkout.paymentTransactionId,
      bankCardNumber: checkout.bankCardNumber,
      bankCvv: checkout.bankCvv
    };

    const order = {
      id: `ORD-${Date.now()}`,
      receiptNumber: `INV-${Date.now().toString().slice(-6)}`,
      customerId: customer.id,
      customer: customerName(customer),
      total: cartTotal,
      amountPaid: cartTotal,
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
        qty: Number(item.qty || 1),
        price: Number(item.price || 0)
      }))
    };

    setCheckoutNotice("Saving order...");

    try {
      if (firebaseReady) {
        const orderRef = await addDoc(collection(customerDb, "orders"), {
          id: order.id,
          receiptNumber: order.receiptNumber,
          customerId: order.customerId,
          customer: order.customer,
          total: order.total,
          amountPaid: order.amountPaid,
          customerLocation: order.customerLocation,
          customerAddress: order.customerAddress,
          status: order.status,
          paymentStatus: order.paymentStatus,
          paymentMethod: order.paymentMethod,
          delivery: order.delivery,
          items: order.items,
          createdAt: serverTimestamp()
        });

        const itemWrites = order.items.map((item) => addDoc(collection(customerDb, "orderItems"), {
          orderId: order.id,
          orderDocId: orderRef.id,
          customerId: order.customerId,
          productId: item.productId || item.sku,
          sku: item.sku,
          name: item.name,
          qty: item.qty,
          price: item.price || 0,
          createdAt: serverTimestamp()
        }));

        await Promise.allSettled(itemWrites);
        await Promise.allSettled([addDoc(collection(customerDb, "invoices"), {
          id: order.receiptNumber,
          orderId: order.id,
          customerId: order.customerId,
          amount: order.total,
          paymentMethod: order.paymentMethod,
          status: "Paid",
          createdAt: serverTimestamp()
        })]);

        await Promise.allSettled(cart.filter((item) => item.docId).map((item) => deleteDoc(doc(customerDb, "cartItems", item.docId))));
      }
    } catch (error) {
      console.error(error);
      setCheckoutNotice("Order not completed: please try again.");
      return;
    }

    setOrders((items) => [order, ...items]);
    setReceipt(order);
    setCart([]);
    setCheckout(checkoutDefaults(customer));
    setCheckoutNotice(`Order placed successfully: ${order.id}`);
    setActive("orders");
  }

  async function submitQuery(event) {
    event.preventDefault();
    if (!query.message.trim()) return;
    const ticket = {
      id: `TCK-${Date.now().toString().slice(-5)}`,
      customerId: customer.id,
      customer: customerName(customer),
      customerName: customerName(customer),
      contacts: query.anonymous ? "" : query.contacts,
      anonymous: query.anonymous,
      requestType: query.requestType,
      message: query.message.trim(),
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
      setTickets((items) => [ticket, ...items]);
      setQuery({ requestType: "Question", message: "", contacts: "", anonymous: false });
    } catch (error) {
      console.error(error);
      setQuery((current) => ({ ...current, message: current.message }));
    }
  }

  function logoutCustomer() {
    localStorage.removeItem(SESSION_KEY);
    window.location.href = "customer-login.html";
  }

  return (
    <div className="appShell">
      <aside className="sidePanel">
        <a className="brandLockup compact" href="index.html">
          <span className="brandMark">DT</span>
          <span className="brandText">
            <strong>Datamak Technologies</strong>
            <small>Customer App</small>
          </span>
        </a>
        <nav className="tabList" aria-label="Customer commerce modules">
          {[
            ["products", "Products", "products"],
            ["cart", "Cart", "cart"],
            ["orders", "Orders", "orders"],
            ["queries", "Account", "account"]
          ].map(([id, label, icon]) => (
            <button key={id} className={active === id ? "tab active" : "tab"} type="button" onClick={() => setActive(id)}>
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </nav>
        <div className="themeSwitch" aria-hidden="true">
          <Icon name="sun" />
          <span className="toggleTrack"><span /></span>
          <Icon name="moon" />
        </div>
        <p className="sideCopyright">© 2025 Datamak Technologies<br />All rights reserved.</p>
        <section className="sideVisual" aria-hidden="true">
          <img src={workbench} alt="" />
        </section>
      </aside>

      <main className="mainContent">
        <header className="topbar">
          <div>
            <p className="eyebrow">Customer App</p>
            <h1>{active === "products" ? "Products" : active === "cart" ? "Shopping Cart" : active === "checkout" ? "Checkout" : active === "orders" ? "Orders And Receipts" : "Customer Queries"}</h1>
          </div>
          {active === "products" && (
            <label className="searchBox">
              <span className="srOnly">Search products</span>
              <input value={filters.search} onChange={(event) => updateFilter("search", event.target.value)} placeholder="Search products" />
              <Icon name="search" />
            </label>
          )}
          <div className="topbarActions">
            <button className="ghostButton" type="button" onClick={logoutCustomer}>
              <Icon name="logout" />
              Log out
            </button>
          </div>
        </header>
        {checkoutNotice !== "Cart ready" && <div className="authNotice">{checkoutNotice}</div>}

        {active === "products" && (
          <section className="productScreen">
            <article className="filterPanel">
              <FilterGroup label="Categories">
                <FilterChip active={filters.category === "all"} onClick={() => updateFilter("category", "all")}>All</FilterChip>
                {ICT_CATEGORIES.map((category) => (
                  <FilterChip key={category} active={filters.category === category} onClick={() => updateFilter("category", category)}>{category}</FilterChip>
                ))}
              </FilterGroup>
              <FilterGroup label="Brands">
                <FilterChip active={filters.brand === "all"} onClick={() => updateFilter("brand", "all")}>All brands</FilterChip>
                {visibleBrands.map((brand) => (
                  <FilterChip key={brand} active={filters.brand === brand} onClick={() => updateFilter("brand", brand)}>{brand}</FilterChip>
                ))}
                {brands.length > visibleBrands.length && <FilterChip active={false} onClick={() => undefined}>+{brands.length - visibleBrands.length} more</FilterChip>}
              </FilterGroup>
              <FilterGroup label="Availability">
                {[["all", "Any"], ["Available", "Available"], ["Out of stock", "Out of stock"]].map(([value, label]) => (
                  <FilterChip key={value} active={filters.availability === value} onClick={() => updateFilter("availability", value)}>{label}</FilterChip>
                ))}
              </FilterGroup>
              <FilterGroup label="Condition">
                <FilterChip active={filters.condition === "all"} onClick={() => updateFilter("condition", "all")}>All cond</FilterChip>
                {PRODUCT_CONDITIONS.map((condition) => (
                  <FilterChip key={condition} active={filters.condition === condition} onClick={() => updateFilter("condition", condition)}>{condition}</FilterChip>
                ))}
              </FilterGroup>
              <div className="filterGroup">
                <span className="filterLabel">Price range</span>
                <div className="priceInputs">
                  <input type="number" min="0" value={filters.priceMin} onChange={(event) => updateFilter("priceMin", event.target.value)} placeholder="Min price" />
                  <span>-</span>
                  <input type="number" min="0" value={filters.priceMax} onChange={(event) => updateFilter("priceMax", event.target.value)} placeholder="Max price" />
                </div>
              </div>
              <FilterGroup label="Sort by">
                {[["newest", "Newest"], ["lowest", "Lowest"], ["highest", "Highest"], ["popularity", "Popularity"]].map(([value, label]) => (
                  <FilterChip key={value} active={filters.sort === value} onClick={() => updateFilter("sort", value)}>{label}</FilterChip>
                ))}
              </FilterGroup>
              <button className="clearFilters" type="button" onClick={() => {
                setFilters(INITIAL_FILTERS);
                setSelectedProduct(null);
              }}>
                <Icon name="refresh" />
                Clear all
              </button>
            </article>

              <div className="catalogGrid">
                {filteredProducts.map((product) => (
                  <article className="productCard" key={product.id}>
                    <button className="favoriteButton" type="button" aria-label={`Save ${product.name}`}>
                      <Icon name="heart" />
                    </button>
                    {product.imageUrl && <img className="productThumb" src={product.imageUrl} alt={product.name} />}
                    <h3>{product.name}</h3>
                    <p>{product.brand || "ICT"} · {product.category || "Hardware"}</p>
                    <strong className="productPrice">{formatMoney(product.price)}</strong>
                    <span className={product.stock > 0 ? "availabilityBadge" : "availabilityBadge warn"}>
                      <span />
                      {product.stock > 0 ? "Available" : "Out of stock"}
                    </span>
                    <div className="buttonRow">
                      <button className="miniButton detailsButton" type="button" onClick={() => setSelectedProduct(product)}>
                        <Icon name="search" />
                        Details
                      </button>
                      <button className="miniButton cartButton" type="button" onClick={() => addProductToCart(product)} disabled={product.stock <= 0}>
                        <Icon name="cart" />
                        Add to cart
                      </button>
                    </div>
                  </article>
                ))}
              </div>
          </section>
        )}

        {active === "cart" && (
          <section className="screenGrid">
            <article className="panel wide">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Temporary cart</p>
                  <h2>Selected products</h2>
                </div>
                <span className="statusPill">{formatMoney(cartTotal)}</span>
              </div>
              <CartList cart={cart} onQuantity={updateCartQuantity} onRemove={removeCartItem} />
              <div className="priceBand">
                <strong>Total: {formatMoney(cartTotal)}</strong>
                <button className="primaryButton" type="button" onClick={() => setActive("checkout")} disabled={!cart.length}>
                  <Icon name="checkout" />
                  Checkout
                </button>
              </div>
            </article>
            <aside className="panel">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Cart totals</p>
                  <h2>Summary</h2>
                </div>
              </div>
              <div className="rowStack">
                <div className="rowItem"><strong>Subtotal</strong><span>{formatMoney(cartTotal)}</span></div>
                <div className="rowItem"><strong>Delivery</strong><span>Calculated at checkout</span></div>
                <div className="rowItem"><strong>Total</strong><span>{formatMoney(cartTotal)}</span></div>
              </div>
            </aside>
          </section>
        )}

        {active === "checkout" && (
          <section className="screenGrid">
            <article className="panel wide">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Confirm order</p>
                  <h2>Delivery and simulated payment</h2>
                </div>
                <span className="statusPill">{checkoutNotice}</span>
              </div>
              <div className="checkoutGrid">
                <label>Full name
                  <input
                    value={checkout.fullName}
                    className={checkoutFieldErrors.fullName ? "input-invalid" : ""}
                    onChange={(event) => setCheckout({ ...checkout, fullName: event.target.value })}
                  />
                  {checkoutFieldErrors.fullName && <span className="field-error-message">{checkoutFieldErrors.fullName}</span>}
                </label>
                <label>Phone number
                  <input
                    value={checkout.phone}
                    className={checkoutFieldErrors.phone ? "input-invalid" : ""}
                    onChange={(event) => setCheckout({ ...checkout, phone: event.target.value })}
                    placeholder="+266"
                  />
                  {checkoutFieldErrors.phone && <span className="field-error-message">{checkoutFieldErrors.phone}</span>}
                </label>
                <label>District
                  <input
                    value={checkout.district}
                    className={checkoutFieldErrors.district ? "input-invalid" : ""}
                    onChange={(event) => setCheckout({ ...checkout, district: event.target.value })}
                  />
                  {checkoutFieldErrors.district && <span className="field-error-message">{checkoutFieldErrors.district}</span>}
                </label>
                <label>Town
                  <input
                    value={checkout.town}
                    className={checkoutFieldErrors.town ? "input-invalid" : ""}
                    onChange={(event) => setCheckout({ ...checkout, town: event.target.value })}
                  />
                  {checkoutFieldErrors.town && <span className="field-error-message">{checkoutFieldErrors.town}</span>}
                </label>
                <label>Delivery option
                  <select value={checkout.deliveryOption} onChange={(event) => setCheckout((current) => ({
                    ...current,
                    deliveryOption: event.target.value,
                    address: event.target.value === "Pickup" ? "" : current.address
                  }))}>
                    <option>Delivery</option>
                    <option>Pickup</option>
                  </select>
                </label>
                <label>Pickup point
                  <input
                    value={checkout.pickupPoint}
                    className={checkoutFieldErrors.pickupPoint ? "input-invalid" : ""}
                    onChange={(event) => setCheckout({ ...checkout, pickupPoint: event.target.value })}
                  />
                  {checkoutFieldErrors.pickupPoint && <span className="field-error-message">{checkoutFieldErrors.pickupPoint}</span>}
                </label>
                {checkout.deliveryOption === "Delivery" ? (
                  <label className="wideInput">Address
                    <textarea
                      value={checkout.address}
                      className={checkoutFieldErrors.address ? "input-invalid" : ""}
                      onChange={(event) => setCheckout({ ...checkout, address: event.target.value })}
                    />
                    {checkoutFieldErrors.address && <span className="field-error-message">{checkoutFieldErrors.address}</span>}
                  </label>
                ) : null}
                <label>Payment method
                  <select value={checkout.paymentMethod} onChange={(event) => setCheckout((current) => ({
                    ...current,
                    paymentMethod: event.target.value,
                    paymentMerchant: "",
                    paymentTransactionId: "",
                    bankCardNumber: "",
                    bankCvv: ""
                  }))}>
                    <option>M-Pesa</option>
                    <option>EcoCash</option>
                    <option>Bank Card</option>
                  </select>
                </label>
                {checkout.paymentMethod === "Bank Card" ? (
                  <>
                    <label>Card number
                      <input
                        value={checkout.bankCardNumber}
                        className={checkoutFieldErrors.bankCardNumber ? "input-invalid" : ""}
                        onChange={(event) => setCheckout({ ...checkout, bankCardNumber: event.target.value })}
                        placeholder="1234 5678 9012 3456"
                      />
                      {checkoutFieldErrors.bankCardNumber && <span className="field-error-message">{checkoutFieldErrors.bankCardNumber}</span>}
                    </label>
                    <label>CVV
                      <input
                        value={checkout.bankCvv}
                        className={checkoutFieldErrors.bankCvv ? "input-invalid" : ""}
                        onChange={(event) => setCheckout({ ...checkout, bankCvv: event.target.value })}
                        placeholder="123"
                      />
                      {checkoutFieldErrors.bankCvv && <span className="field-error-message">{checkoutFieldErrors.bankCvv}</span>}
                    </label>
                  </>
                ) : (
                  <>
                    <label>Merchant name
                      <input
                        value={checkout.paymentMerchant}
                        className={checkoutFieldErrors.paymentMerchant ? "input-invalid" : ""}
                        onChange={(event) => setCheckout({ ...checkout, paymentMerchant: event.target.value })}
                        placeholder={checkout.paymentMethod === "EcoCash" ? "Enter EcoCash merchant" : "Enter M-Pesa merchant"}
                      />
                      {checkoutFieldErrors.paymentMerchant && <span className="field-error-message">{checkoutFieldErrors.paymentMerchant}</span>}
                    </label>
                    <label>Transaction ID
                      <input
                        value={checkout.paymentTransactionId}
                        className={checkoutFieldErrors.paymentTransactionId ? "input-invalid" : ""}
                        onChange={(event) => setCheckout({ ...checkout, paymentTransactionId: event.target.value })}
                        placeholder="Enter transaction reference"
                      />
                      {checkoutFieldErrors.paymentTransactionId && <span className="field-error-message">{checkoutFieldErrors.paymentTransactionId}</span>}
                    </label>
                  </>
                )}
                <div className="rowItem"><strong>Amount to pay</strong><span>{formatMoney(cartTotal)}</span></div>
                <label>Simulated payment amount
                  <input
                    type="number"
                    min="0"
                    value={checkout.paymentAmount}
                    className={checkoutFieldErrors.paymentAmount ? "input-invalid" : ""}
                    onChange={(event) => setCheckout({ ...checkout, paymentAmount: event.target.value })}
                    placeholder={String(cartTotal)}
                  />
                  {checkoutFieldErrors.paymentAmount && <span className="field-error-message">{checkoutFieldErrors.paymentAmount}</span>}
                </label>
              </div>
              <div className="priceBand">
                <strong>Total: {formatMoney(cartTotal)}</strong>
                <button className="primaryButton" type="button" onClick={checkoutCart}>
                  <Icon name="cart" />
                  Confirm order
                </button>
              </div>
            </article>
            <aside className="panel">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Review</p>
                  <h2>Products and quantities</h2>
                </div>
              </div>
              <CartList cart={cart} compact onQuantity={updateCartQuantity} onRemove={removeCartItem} />
            </aside>
          </section>
        )}

        {active === "orders" && (
          <section className="screenGrid">
            <article className="panel wide">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Receipts and invoices</p>
                  <h2>Recent orders</h2>
                </div>
              </div>
              <div className="rowStack">
                {orders.length ? orders.map((order) => (
                  <article className="rowItem" key={order.id}>
                    <strong>{order.id} - {formatMoney(order.total)}</strong>
                    <span>{order.paymentStatus} - {order.paymentMethod || "Payment simulated"} - {order.status}</span>
                    <span>{orderDate(order)} - {(order.items || []).reduce((sum, item) => sum + Number(item.qty || 1), 0)} item(s) - {order.customerLocation || order.delivery?.town || "Location pending"}</span>
                    <span>Receipt: {order.receiptNumber || order.invoiceId || "Generated on checkout"}</span>
                    <button className="miniButton" type="button" onClick={() => {
                      setQuery({
                        requestType: "Delivery Tracking",
                        message: `Please update me on delivery for ${order.id}.`,
                        contacts: checkout.phone,
                        anonymous: false
                      });
                      setActive("queries");
                    }}>Ask about delivery</button>
                  </article>
                )) : (
                  <article className="rowItem">
                    <strong>No orders yet</strong>
                    <span>Completed checkout orders will appear here.</span>
                  </article>
                )}
              </div>
            </article>
            <aside className="panel">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Latest receipt</p>
                  <h2>{receipt?.receiptNumber || "No receipt yet"}</h2>
                </div>
              </div>
              {receipt ? (
                <div className="rowStack">
                  <div className="rowItem"><strong>Order</strong><span>{receipt.id}</span></div>
                  <div className="rowItem"><strong>Payment</strong><span>{receipt.paymentMethod}</span></div>
                  <div className="rowItem"><strong>Total</strong><span>{formatMoney(receipt.total)}</span></div>
                  <div className="rowItem"><strong>Delivery</strong><span>{receipt.delivery.town}, {receipt.delivery.district}</span></div>
                </div>
              ) : (
                <div className="rowItem">
                  <strong>Receipt pending</strong>
                  <span>Place an order to generate an invoice summary.</span>
                </div>
              )}
            </aside>
          </section>
        )}

        {active === "queries" && (
          <section className="screenGrid">
            <article className="panel wide">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Customer queries</p>
                  <h2>Questions, complaints, and delivery tracking</h2>
                </div>
              </div>
              <form className="ticketForm" onSubmit={submitQuery}>
                <select value={query.requestType} onChange={(event) => setQuery({ ...query, requestType: event.target.value })}>
                  <option>Question</option>
                  <option>Complaint</option>
                  <option>Delivery Tracking</option>
                </select>
                <input value={query.contacts} onChange={(event) => setQuery({ ...query, contacts: event.target.value })} placeholder="Contact phone or email" disabled={query.anonymous} />
                <label className="checkboxLine">
                  <input type="checkbox" checked={query.anonymous} onChange={(event) => setQuery({ ...query, anonymous: event.target.checked, contacts: event.target.checked ? "" : query.contacts })} />
                  Submit anonymously
                </label>
                <textarea value={query.message} onChange={(event) => setQuery({ ...query, message: event.target.value })} placeholder="Write your message" required />
                <button className="primaryButton" type="submit">Send query</button>
              </form>
            </article>
            <aside className="panel">
              <div className="panelHeader">
                <div>
                  <p className="eyebrow">Responses</p>
                  <h2>Admin replies</h2>
                </div>
              </div>
              <div className="rowStack">
                {tickets.length ? tickets.map((ticket) => (
                  <article className="rowItem" key={ticket.docId || ticket.id}>
                    <strong>{ticket.requestType || "Question"} - {ticket.status || "Submitted"}</strong>
                    <div className="messageBlock">
                      <strong>Customer message</strong>
                      <span>{ticket.message}</span>
                    </div>
                    <div className="messageBlock adminMessage">
                      <strong>Admin response</strong>
                      <span>{ticket.response || "Awaiting admin response"}</span>
                    </div>
                  </article>
                )) : <article className="rowItem"><strong>No queries yet</strong><span>Send a question or complaint to admin.</span></article>}
              </div>
            </aside>
          </section>
        )}
        <nav className="bottomNav" aria-label="Primary customer navigation">
          {[
            ["products", "Products", "products"],
            ["cart", "Cart", "cart"],
            ["orders", "Orders", "orders"],
            ["queries", "Queries", "checkout"]
          ].map(([id, label, icon]) => (
            <button key={id} className={active === id ? "tab active" : "tab"} type="button" onClick={() => setActive(id)}>
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </nav>
      </main>
    </div>
  );
}

function CartList({ cart, onQuantity, onRemove, compact = false }) {
  if (!cart.length) {
    return (
      <div className="rowStack">
        <article className="rowItem">
          <strong>Cart is empty</strong>
          <span>Add products before checkout.</span>
        </article>
      </div>
    );
  }

  return (
    <div className="rowStack">
      {cart.map((item) => (
        <article className="rowItem cartLine" key={`${item.sku}-${item.docId || item.name}`}>
          <div>
            <strong>{item.name}</strong>
            <span>{item.sku} - {formatMoney(item.price)} each</span>
            <span>Subtotal: {formatMoney(Number(item.price || 0) * Number(item.qty || 1))}</span>
          </div>
          {!compact && (
            <div className="cartControls">
              <button className="miniButton" type="button" onClick={() => onQuantity(item, Number(item.qty || 1) - 1)}>-</button>
              <input value={item.qty || 1} onChange={(event) => onQuantity(item, event.target.value)} aria-label={`${item.name} quantity`} />
              <button className="miniButton" type="button" onClick={() => onQuantity(item, Number(item.qty || 1) + 1)}>+</button>
              <button className="miniButton" type="button" onClick={() => onRemove(item)}>Remove</button>
            </div>
          )}
          {compact && <span>Qty {item.qty || 1}</span>}
        </article>
      ))}
    </div>
  );
}

export default App;
