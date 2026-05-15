// ==================== INITIALIZATION ====================

function getDefaultCenterUsers(){
  return [
    {id: 1, username: "center1", password: "Center@123", center: "yelahanka", centerNum: 1},
    {id: 2, username: "center2", password: "Center@123", center: "mysore road", centerNum: 2},
    {id: 3, username: "center3", password: "Center@123", center: "JP nagar", centerNum: 3},
    {id: 4, username: "center4", password: "Center@123", center: "manglore", centerNum: 4},
    {id: 5, username: "center5", password: "Center@123", center: "mysore", centerNum: 5},
    {id: 6, username: "center6", password: "Center@123", center: "belagavi", centerNum: 6},
    {id: 7, username: "center7", password: "Center@123", center: "hubballi", centerNum: 7},
    {id: 8, username: "center8", password: "Center@123", center: "kalaburgi", centerNum: 8},
    {id: 9, username: "center9", password: "Center@123", center: "tumakur", centerNum: 9}
  ];
}

// Helper function to ensure data structures are initialized
function initializeLocalStorage() {
  // Initialize center users
  if(!localStorage.getItem("centerUsers")){
    let defaultUsers = getDefaultCenterUsers();
    localStorage.setItem("centerUsers", JSON.stringify(defaultUsers));
  }

  // Initialize inventory storage for each center
  if(!localStorage.getItem("centerInventories")){
    let inventories = {};
    for(let i = 1; i <= 9; i++){
      inventories[String(i)] = [];
    }
    localStorage.setItem("centerInventories", JSON.stringify(inventories));
  }

  // Initialize requests storage if needed
  if(!localStorage.getItem("inventoryRequests")){
    localStorage.setItem("inventoryRequests", JSON.stringify([]));
  }
}

// Call initialization on page load
initializeLocalStorage();

// Restore any missing default center users if records were deleted from localStorage
ensureDefaultCenterUsers();

// Ensure stored center names are up to date (in case localStorage already had old values)
updateStoredCenterNames();

// Initialize default users on first load
if(!localStorage.getItem("centerUsers")){
  let defaultUsers = getDefaultCenterUsers();
  localStorage.setItem("centerUsers", JSON.stringify(defaultUsers));
}

function ensureDefaultCenterUsers(){
  const defaultUsers = getDefaultCenterUsers();
  const users = getCenterUsers();
  const usedCenterNums = new Set(users.map(u => u.centerNum));
  let maxId = users.length > 0 ? Math.max(...users.map(u => Number(u.id) || 0)) : 0;
  let changed = false;

  defaultUsers.forEach(defaultUser => {
    if(!usedCenterNums.has(defaultUser.centerNum)){
      maxId += 1;
      users.push({
        id: maxId,
        username: defaultUser.username,
        password: defaultUser.password,
        center: defaultUser.center,
        centerNum: defaultUser.centerNum
      });
      changed = true;
    }
  });

  if(changed){
    saveCenterUsers(users);
  }
}

function updateStoredCenterNames(){
  const centerNameMap = {
    1: "yelahanka",
    2: "mysore road",
    3: "JP nagar",
    4: "manglore",
    5: "mysore",
    6: "belagavi",
    7: "hubballi",
    8: "kalaburgi",
    9: "tumakur"
  };

  let users = getCenterUsers();
  let updated = false;

  users.forEach(user => {
    const desired = centerNameMap[user.centerNum];
    if(desired && user.center !== desired){
      user.center = desired;
      updated = true;
    }
  });

  if(updated){
    saveCenterUsers(users);
  }
}

// Initialize inventory storage for each center
if(!localStorage.getItem("centerInventories")){
  let inventories = {};
  for(let i = 1; i <= 9; i++){
    inventories[String(i)] = [];
  }
  localStorage.setItem("centerInventories", JSON.stringify(inventories));
}

// Master credentials (hardcoded)
const MASTER_USERNAME = "admin";
const MASTER_PASSWORD = "Admin@123";

// Mapping from center number to center display name
const CENTER_NAME_MAP = {
  1: "yelahanka",
  2: "mysore road",
  3: "JP nagar",
  4: "manglore",
  5: "mysore",
  6: "belagavi",
  7: "hubballi",
  8: "kalaburgi",
  9: "tumakur"
};

const CENTER_NAME_TO_NUM = {
  "yelahanka": 1,
  "yalahanka": 1,
  "gopalanmall": 1,
  "mysoreroad": 2,
  "jpnagar": 3,
  "manglore": 4,
  "mangalore": 4,
  "mangaluru": 4,
  "mysore": 5,
  "mysuru": 5,
  "belagavi": 6,
  "belgaum": 6,
  "hubballi": 7,
  "hubli": 7,
  "hubbali": 7,
  "hubblli": 7,
  "hublii": 7,
  "hubballidharwad": 7,
  "hublidharwad": 7,
  "kalaburgi": 8,
  "kalburgi": 8,
  "gulbarga": 8,
  "tumakur": 9,
  "tumkur": 9
};

const CENTER_FUZZY_KEYWORDS = [
  { num: 1, keys: ["yelahanka", "yalahanka", "gopalanmall"] },
  { num: 2, keys: ["mysoreroad"] },
  { num: 3, keys: ["jpnagar", "jpngr"] },
  { num: 4, keys: ["manglore", "mangalore", "mangaluru"] },
  { num: 5, keys: ["mysore", "mysuru"] },
  { num: 6, keys: ["belagavi", "belgaum"] },
  { num: 7, keys: ["hubballi", "hubli", "hubbali", "hubballidharwad", "hublidharwad"] },
  { num: 8, keys: ["kalaburgi", "kalburgi", "gulbarga"] },
  { num: 9, keys: ["tumakur", "tumkur"] }
];

function getCenterName(centerNum) {
  return CENTER_NAME_MAP[centerNum] || "Center " + centerNum;
}

function normalizeCenterName(name) {
  return String(name || "").toLowerCase().trim().replace(/[^a-z0-9]/g, "");
}

function getCenterNumberByName(name) {
  const key = normalizeCenterName(name);
  if (!key) return null;

  if (CENTER_NAME_TO_NUM[key]) {
    return CENTER_NAME_TO_NUM[key];
  }

  for (const group of CENTER_FUZZY_KEYWORDS) {
    if (group.keys.some(k => key.includes(k))) {
      return group.num;
    }
  }

  return null;
}

function buildBarcode(centerNum, item, indexHint){
  if(item && item.barcode && String(item.barcode).trim() !== ""){
    return String(item.barcode).trim();
  }

  const sku = item && item.sku ? String(item.sku).trim() : "";
  if(sku && sku !== "-"){
    return sku;
  }

  const namePart = (item && item.name ? String(item.name) : "item")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 10) || "ITEM";

  const idPart = item && item.id ? String(item.id) : String(indexHint || 0);
  return `C${centerNum}-${namePart}-${idPart}`;
}

function ensureInventoryBarcodes(){
  try {
    const inventories = getCenterInventories();
    let changed = false;

    for(let centerNum = 1; centerNum <= 9; centerNum++){
      const key = String(centerNum);
      const items = inventories[key] || [];

      items.forEach((item, index) => {
        const expectedBarcode = buildBarcode(centerNum, item, index + 1);
        if(item.barcode !== expectedBarcode){
          item.barcode = expectedBarcode;
          changed = true;
        }
      });

      inventories[key] = items;
    }

    if(changed){
      saveCenterInventories(inventories);
    }
  } catch(err) {
    console.error("Barcode migration failed:", err);
  }
}

// ==================== UI FUNCTIONS ====================

function showMasterLogin(){
  document.getElementById("loginTypeSelection").style.display = "none";
  document.getElementById("masterLoginForm").style.display = "block";
  document.getElementById("centerLoginForm").style.display = "none";
  document.getElementById("pageSubtitle").style.display = "none";
  document.getElementById("masterUsername").focus();
}

function showCenterLogin(){
  document.getElementById("loginTypeSelection").style.display = "none";
  document.getElementById("masterLoginForm").style.display = "none";
  document.getElementById("centerLoginForm").style.display = "block";
  document.getElementById("pageSubtitle").style.display = "none";
  document.getElementById("centerUsername").focus();
}

function goBack(){
  // Reset to stylesheet-driven layout (grid/cards), not hardcoded block.
  document.getElementById("loginTypeSelection").style.display = "";
  document.getElementById("masterLoginForm").style.display = "none";
  document.getElementById("centerLoginForm").style.display = "none";
  document.getElementById("pageSubtitle").style.display = "block";
  clearLoginForms();
}

function navigateBack(){
  // Navigate back in history if possible. Otherwise, go to the login page.
  if(window.history.length > 1){
    window.history.back();
  } else {
    window.location = "index.html";
  }
}

function handleEnter(event, type){
  if(event.key === "Enter"){
    if(type === "master") masterLogin();
    else if(type === "center") centerLogin();
  }
}

function clearLoginForms(){
  document.getElementById("masterUsername").value = "";
  document.getElementById("masterPassword").value = "";
  document.getElementById("centerUsername").value = "";
  document.getElementById("centerPassword").value = "";
  document.getElementById("masterError").textContent = "";
  document.getElementById("centerError").textContent = "";
}

// ==================== MASTER LOGIN ====================

function masterLogin(){
  let username = document.getElementById("masterUsername").value.trim();
  let password = document.getElementById("masterPassword").value;

  if(username === "" || password === ""){
    document.getElementById("masterError").textContent = "Username and Password are required";
    return;
  }

  if(username === MASTER_USERNAME && password === MASTER_PASSWORD){
    localStorage.setItem("userRole", "master");
    localStorage.setItem("username", username);
    localStorage.removeItem("centerID");
    window.location = "masterdashboard.html";
  } else {
    document.getElementById("masterError").textContent = "Invalid Username or Password";
    document.getElementById("masterPassword").value = "";
  }
}

// ==================== CENTER LOGIN ====================

function centerLogin(){
  let username = document.getElementById("centerUsername").value.trim();
  let password = document.getElementById("centerPassword").value;

  if(username === "" || password === ""){
    document.getElementById("centerError").textContent = "Username and Password are required";
    return;
  }

  let users = JSON.parse(localStorage.getItem("centerUsers"));
  let user = users.find(u => u.username === username && u.password === password);

  if(user){
    localStorage.setItem("userRole", "center");
    localStorage.setItem("username", user.username);
    localStorage.setItem("centerID", user.centerNum);
    localStorage.setItem("centerName", user.center);
    window.location = "centerdashboard.html";
  } else {
    document.getElementById("centerError").textContent = "Invalid Username or Password";
    document.getElementById("centerPassword").value = "";
  }
}

// ==================== LOGOUT FUNCTION ====================

function logout(){
  if(confirm("Are you sure you want to logout?")){
    localStorage.removeItem("userRole");
    localStorage.removeItem("username");
    localStorage.removeItem("centerID");
    localStorage.removeItem("centerName");
    window.location = "index.html";
  }
}

// ==================== SESSION CHECK ====================

function checkSession(){
  let role = localStorage.getItem("userRole");
  if(!role){
    window.location = "index.html";
  }
  return role;
}

// ==================== USER MANAGEMENT (MASTER FUNCTIONS) ====================

function getCenterUsers(){
  return JSON.parse(localStorage.getItem("centerUsers")) || [];
}

function saveCenterUsers(users){
  localStorage.setItem("centerUsers", JSON.stringify(users));
}

function addCenterUser(username, password, centerNum, centerName){
  let users = getCenterUsers();
  
  if(users.find(u => u.username === username)){
    alert("Username already exists!");
    return false;
  }

  let newUser = {
    id: users.length > 0 ? Math.max(...users.map(u => u.id)) + 1 : 1,
    username: username,
    password: password,
    center: centerName,
    centerNum: centerNum
  };

  users.push(newUser);
  saveCenterUsers(users);
  return true;
}

function updateCenterUser(id, username, password, centerNum, centerName){
  let users = getCenterUsers();
  let userIndex = users.findIndex(u => u.id === id);

  if(userIndex === -1){
    alert("User not found!");
    return false;
  }

  if(users.find(u => u.id !== id && u.username === username)){
    alert("Username already taken by another user!");
    return false;
  }

  users[userIndex] = {
    id: id,
    username: username,
    password: password,
    center: centerName,
    centerNum: centerNum
  };

  saveCenterUsers(users);
  return true;
}

function deleteCenterUser(id){
  if(confirm("Are you sure you want to delete this user?")){
    let users = getCenterUsers();
    users = users.filter(u => u.id !== id);
    saveCenterUsers(users);
    return true;
  }
  return false;
}

// ==================== INVENTORY MANAGEMENT ====================

function getCenterInventories(){
  try {
    let data = localStorage.getItem("centerInventories");
    if(!data) {
      initializeLocalStorage();
      return getCenterInventories();
    }
    return JSON.parse(data) || {};
  } catch(err) {
    console.error("Error reading center inventories:", err);
    initializeLocalStorage();
    return getCenterInventories();
  }
}

function saveCenterInventories(inventories){
  try {
    localStorage.setItem("centerInventories", JSON.stringify(inventories));
  } catch(err) {
    console.error("Error saving center inventories:", err);
    alert("Error saving data. Please try again.");
  }
}

function getInventoryForCenter(centerNum){
  let inventories = getCenterInventories();
  return inventories[String(centerNum)] || [];
}

function saveInventoryForCenter(centerNum, items){
  let inventories = getCenterInventories();
  inventories[String(centerNum)] = items;
  saveCenterInventories(inventories);
}

function resetInventoryForCenter(centerNum){
  try {
    if (!confirm(`Reset all inventory for ${getCenterName(centerNum)} to 0?`)) {
      return false;
    }

    const inventories = getCenterInventories();
    inventories[String(centerNum)] = [];
    saveCenterInventories(inventories);
    return true;
  } catch(err) {
    console.error("Error resetting center inventory:", err);
    alert("Error resetting inventory. Please try again.");
    return false;
  }
}

function persistAddedInventoryToIotDataset(centerNum, item){
  if(!item || typeof fetch !== "function"){
    return;
  }

  fetch("/api/dataset/iot-inventory/add", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      sku: item.sku || "-",
      item_name: item.name || "",
      category: item.category || "Other",
      quantity: item.quantity || 1,
      price: item.price || 0,
      center_num: centerNum,
      center_name: getCenterName(centerNum),
      date_added: item.dateAdded || new Date().toISOString().slice(0, 10)
    })
  }).catch(err => {
    console.warn("Failed to persist added inventory to iot CSV:", err);
  });
}

function addInventoryItem(centerNum, sku, itemName, quantity, price, category, skipServerPersist){
  try {
    let items = getInventoryForCenter(centerNum);
    
    let newItem = {
      id: items.length > 0 ? Math.max(...items.map(i => i.id)) + 1 : 1,
      sku: sku || "-",
      barcode: (sku && sku !== "-") ? sku : buildBarcode(centerNum, { sku: sku || "-", name: itemName }, items.length + 1),
      name: itemName,
      quantity: parseInt(quantity),
      price: parseFloat(price),
      category: category,
      dateAdded: new Date().toLocaleDateString()
    };

    items.push(newItem);
    saveInventoryForCenter(centerNum, items);
    // Only persist to server CSV during manual entries, not during bulk CSV imports
    if (!skipServerPersist) {
      persistAddedInventoryToIotDataset(centerNum, newItem);
    }
    return true;
  } catch(err) {
    console.error("Error adding inventory item:", err);
    alert("Error adding item. Please refresh and try again.");
    return false;
  }
}

function updateInventoryItem(centerNum, itemId, sku, itemName, quantity, price, category){
  try {
    let items = getInventoryForCenter(centerNum);
    let itemIndex = items.findIndex(i => i.id === itemId);

    if(itemIndex === -1){
      alert("Item not found!");
      return false;
    }

    items[itemIndex] = {
      id: itemId,
      sku: sku || "-",
      barcode: buildBarcode(centerNum, { ...items[itemIndex], sku: sku || "-", name: itemName }, itemId),
      name: itemName,
      quantity: parseInt(quantity),
      price: parseFloat(price),
      category: category,
      dateAdded: items[itemIndex].dateAdded
    };

    saveInventoryForCenter(centerNum, items);
    return true;
  } catch(err) {
    console.error("Error updating inventory item:", err);
    alert("Error updating item. Please refresh and try again.");
    return false;
  }
}

function deleteInventoryItem(centerNum, itemId){
  try {
    if(confirm("Are you sure you want to delete this item?")){
      let items = getInventoryForCenter(centerNum);
      items = items.filter(i => i.id !== itemId);
      saveInventoryForCenter(centerNum, items);
      return true;
    }
    return false;
  } catch(err) {
    console.error("Error deleting inventory item:", err);
    alert("Error deleting item. Please refresh and try again.");
    return false;
  }
}

function getAllCentersInventory(){
  let inventories = getCenterInventories();
  let allData = [];
  
  for(let centerNum = 1; centerNum <= 9; centerNum++){
    let items = inventories[String(centerNum)] || [];
    items.forEach(item => {
      allData.push({
        center: getCenterName(centerNum),
        centerNum: centerNum,
        ...item
      });
    });
  }
  
  return allData;
}

function upsertInventoryItem(centerNum, sku, itemName, quantity, price, category){
  try {
    const safeSku = (sku || "-").toString().trim() || "-";
    const safeName = (itemName || "").toString().trim();
    if(!safeName) return "skipped";

    let qty = parseInt(quantity);
    if(!Number.isFinite(qty) || qty <= 0) qty = 1;

    let safePrice = parseFloat(price);
    if(!Number.isFinite(safePrice) || safePrice < 0) safePrice = 0;

    const safeCategory = (category || "Other").toString().trim() || "Other";
    const items = getInventoryForCenter(centerNum);

    let existing = null;
    if(safeSku !== "-"){
      existing = items.find(i => i.sku === safeSku || i.barcode === safeSku);
    }
    if(!existing){
      existing = items.find(i => i.name === safeName && i.category === safeCategory);
    }

    if(existing){
      updateInventoryItem(
        centerNum,
        existing.id,
        safeSku,
        existing.name || safeName,
        qty,
        safePrice > 0 ? safePrice : existing.price,
        existing.category || safeCategory
      );
      return "updated";
    }

    addInventoryItem(centerNum, safeSku, safeName, qty, safePrice, safeCategory);
    return "added";
  } catch(err) {
    console.error("Upsert inventory item failed:", err);
    return "error";
  }
}

function clearSpecificCentersInventoryOnce(){
  const cleanupFlag = "clear_center1_center4_inventory_v1_done";
  if(localStorage.getItem(cleanupFlag) === "done"){
    return;
  }

  try {
    const inventories = getCenterInventories();
    localStorage.setItem("centerInventories_backup_before_clear_center1_center4_v1", JSON.stringify(inventories));

    inventories["1"] = [];
    inventories["4"] = [];

    saveCenterInventories(inventories);
    localStorage.setItem(cleanupFlag, "done");
  } catch(err) {
    console.error("Center cleanup failed:", err);
  }
}

clearSpecificCentersInventoryOnce();
ensureInventoryBarcodes();