// State management
let ingredients = [];
let bags = [];
let compartments = {};
let selectedCompartment = 1;
let itemHistory = [];
let bagHistory = [];
let overviewData = null;
let overviewMode = 'grouped'; // 'grouped' or 'aggregated'

// API endpoints
const API = {
    items: '/api/items',
    compartments: '/api/compartments',
    bags: '/api/bags',
    itemHistory: '/api/history/items',
    bagHistory: '/api/history/bags'
};

// Utility functions
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showToast(message, type = 'success') {
    const toast = document.getElementById('toast');
    if (toast) {
        toast.textContent = message;
        toast.className = `toast ${type} show`;
        
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }
}

// Load history for autocomplete
async function loadItemHistory() {
    try {
        const response = await fetch(API.itemHistory);
        if (response.ok) {
            itemHistory = await response.json();
            console.log('Item history loaded:', itemHistory.length, 'items');
        }
    } catch (error) {
        console.error('Error loading item history:', error);
    }
}

async function loadBagHistory() {
    try {
        const response = await fetch(API.bagHistory);
        if (response.ok) {
            bagHistory = await response.json();
            console.log('Bag history loaded:', bagHistory.length, 'bag templates');
            bagHistory.forEach(bag => {
                console.log(`- ${bag.name}: ${bag.items.length} items`);
            });
        }
    } catch (error) {
        console.error('Error loading bag history:', error);
    }
}

// Autocomplete functionality
function setupAutocomplete(inputId, dropdownId, dataSource, onSelect) {
    const input = document.getElementById(inputId);
    const dropdown = document.getElementById(dropdownId);
    
    if (!input || !dropdown) {
        console.warn(`Autocomplete setup failed for ${inputId}: input or dropdown not found`);
        return;
    }
    
    console.log(`Autocomplete setup for ${inputId} with ${dataSource.length} items`);
    
    let selectedIndex = -1;
    
    input.addEventListener('input', () => {
        const value = input.value.trim().toLowerCase();
        
        // Show all items when empty or filter based on input
        let filtered;
        if (value.length === 0) {
            filtered = dataSource.slice(0, 10); // Show first 10 items
        } else {
            filtered = dataSource.filter(item => {
                if (typeof item === 'string') {
                    return item.toLowerCase().includes(value);
                } else {
                    return item.name.toLowerCase().includes(value);
                }
            });
        }
        
        if (filtered.length === 0) {
            dropdown.classList.remove('show');
            return;
        }
        
        // Render dropdown
        dropdown.innerHTML = filtered.map((item, index) => {
            if (typeof item === 'string') {
                return `<div class="autocomplete-item" data-index="${index}">
                    <div class="autocomplete-item-name">${escapeHtml(item)}</div>
                </div>`;
            } else {
                return `<div class="autocomplete-item" data-index="${index}">
                    <div class="autocomplete-item-name">${escapeHtml(item.name)}</div>
                    ${item.description ? `<div class="autocomplete-item-description">${escapeHtml(item.description)}</div>` : ''}
                </div>`;
            }
        }).join('');
        
        dropdown.classList.add('show');
        selectedIndex = -1;
        
        // Add click handlers
        dropdown.querySelectorAll('.autocomplete-item').forEach((el, index) => {
            el.addEventListener('click', () => {
                onSelect(filtered[index]);
                dropdown.classList.remove('show');
            });
        });
    });
    
    // Keyboard navigation
    input.addEventListener('keydown', (e) => {
        const items = dropdown.querySelectorAll('.autocomplete-item');
        
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectedIndex = Math.min(selectedIndex + 1, items.length - 1);
            updateSelection(items, selectedIndex);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectedIndex = Math.max(selectedIndex - 1, 0);
            updateSelection(items, selectedIndex);
        } else if (e.key === 'Enter' && selectedIndex >= 0) {
            e.preventDefault();
            items[selectedIndex].click();
        } else if (e.key === 'Escape') {
            dropdown.classList.remove('show');
        }
    });
    
    // Show dropdown on focus if there's data
    input.addEventListener('focus', () => {
        if (dataSource.length > 0) {
            input.dispatchEvent(new Event('input'));
        }
    });
    
    // Close on click outside
    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.classList.remove('show');
        }
    });
}

function updateSelection(items, index) {
    items.forEach((item, i) => {
        if (i === index) {
            item.classList.add('active');
            item.scrollIntoView({ block: 'nearest' });
        } else {
            item.classList.remove('active');
        }
    });
}

function formatDate(isoString) {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);
    
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins} minute${diffMins > 1 ? 's' : ''} ago`;
    if (diffHours < 24) return `${diffHours} hour${diffHours > 1 ? 's' : ''} ago`;
    if (diffDays < 7) return `${diffDays} day${diffDays > 1 ? 's' : ''} ago`;
    
    return date.toLocaleDateString();
}

// View management
function switchView(viewName) {
    // Update nav buttons
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.classList.remove('active');
    });
    const activeBtn = document.querySelector(`[data-view="${viewName}"]`);
    if (activeBtn) {
        activeBtn.classList.add('active');
    }
    
    // Update view panels
    document.querySelectorAll('.view-panel').forEach(panel => {
        panel.classList.remove('active');
    });
    const activePanel = document.getElementById(`view-${viewName}`);
    if (activePanel) {
        activePanel.classList.add('active');
    }
    
    // Reload data if needed
    if (viewName === 'fridge') {
        renderCompartmentsList();
        renderCompartmentDetails(selectedCompartment);
    } else if (viewName === 'overview') {
        renderOverviewView();
    } else if (viewName === 'all-items') {
        renderAllItems();
    } else if (viewName === 'bags') {
        renderBags();
    }
}

// Data loading functions
async function loadAllData() {
    try {
        const [itemsRes, bagsRes] = await Promise.all([
            fetch(API.items),
            fetch(API.bags)
        ]);
        
        if (itemsRes.ok) {
            ingredients = await itemsRes.json();
            organizeByCompartment();
        }
        
        if (bagsRes.ok) {
            bags = await bagsRes.json();
        }
        
        // Initial render
        renderCompartmentsList();
        renderCompartmentDetails(selectedCompartment);
    } catch (error) {
        console.error('Error loading data:', error);
        showToast('Failed to load data', 'error');
    }
}

function organizeByCompartment() {
    compartments = {};
    for (let i = 1; i <= 7; i++) {
        compartments[i] = [];
    }
    
    ingredients.forEach(item => {
        if (item.compartment >= 1 && item.compartment <= 7) {
            compartments[item.compartment].push(item);
        }
    });
}

// Ingredient CRUD operations
async function addIngredient(name, quantity, compartment) {
    try {
        const response = await fetch(API.items, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, quantity, compartment })
        });
        
        if (response.ok) {
            const newItem = await response.json();
            ingredients.push(newItem);
            organizeByCompartment();
            renderCompartmentsList();
            renderCompartmentDetails(selectedCompartment);
            renderAllItems();
            showToast(`${name} added successfully!`);
            return true;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to add item', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error adding ingredient:', error);
        showToast('Failed to add item', 'error');
        return false;
    }
}

async function updateIngredientQuantity(id, newQuantity, compartment) {
    try {
        const item = ingredients.find(i => i.id === id);
        if (!item) return false;
        
        const response = await fetch(`${API.items}/${id}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                name: item.name,
                quantity: newQuantity,
                compartment: compartment
            })
        });
        
        if (response.ok) {
            const updatedItem = await response.json();
            const index = ingredients.findIndex(i => i.id === id);
            ingredients[index] = updatedItem;
            organizeByCompartment();
            renderCompartmentsList();
            renderCompartmentDetails(selectedCompartment);
            renderAllItems();
            return true;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to update item', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error updating ingredient:', error);
        showToast('Failed to update item', 'error');
        return false;
    }
}

async function deleteIngredient(id) {
    const item = ingredients.find(i => i.id === id);
    if (!item) return false;
    
    if (!confirm(`Are you sure you want to delete ${item.name}?`)) {
        return false;
    }
    
    try {
        const response = await fetch(`${API.items}/${id}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            ingredients = ingredients.filter(i => i.id !== id);
            organizeByCompartment();
            renderCompartmentsList();
            renderCompartmentDetails(selectedCompartment);
            renderAllItems();
            showToast(`${item.name} deleted successfully!`);
            return true;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to delete item', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error deleting ingredient:', error);
        showToast('Failed to delete item', 'error');
        return false;
    }
}

// Bag CRUD operations
async function createBag(name, description, compartment, ingredients = [], quantity = 1) {
    try {
        const response = await fetch(API.bags, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name, description, compartment, quantity })
        });
        
        if (response.ok) {
            const newBag = await response.json();
            
            // Add ingredients to the bag (silently)
            for (const ingredient of ingredients) {
                await addItemToBag(newBag.id, ingredient.name, ingredient.quantity, false);
            }
            
            await renderCompartmentDetails(compartment);
            renderCompartmentsList();
            renderBags();
            return newBag.id;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to create bag', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error creating bag:', error);
        showToast('Failed to create bag', 'error');
        return false;
    }
}

async function updateBagQuantity(bagId, newQuantity) {
    if (newQuantity < 1) {
        showToast('Cannot reduce quantity below 1. Delete the bag instead.', 'error');
        return false;
    }
    
    try {
        const response = await fetch(`${API.bags}/${bagId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ quantity: newQuantity })
        });
        
        if (response.ok) {
            await renderCompartmentDetails(selectedCompartment);
            renderCompartmentsList();
            renderBags();
            return true;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to update bag quantity', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error updating bag quantity:', error);
        showToast('Failed to update bag quantity', 'error');
        return false;
    }
}

// Modal state for creating bag
let currentBagCompartment = 1;
let currentQuickAddCompartment = 1;
let bagIngredientsList = [];

function showAddBagForm(compartment) {
    currentBagCompartment = compartment;
    bagIngredientsList = [];
    
    // Clear form
    document.getElementById('new-bag-name').value = '';
    document.getElementById('new-bag-description').value = '';
    document.getElementById('new-bag-quantity').value = '1';
    document.getElementById('bag-ingredient-name').value = '';
    document.getElementById('bag-ingredient-qty').value = '1';
    document.getElementById('bag-ingredients-list').innerHTML = '';
    
    // Show modal
    document.getElementById('create-bag-modal').style.display = 'flex';
}

function closeCreateBagModal() {
    document.getElementById('create-bag-modal').style.display = 'none';
    bagIngredientsList = [];
}

function showQuickAddForm(compartment) {
    currentQuickAddCompartment = compartment;
    
    // Clear form
    document.getElementById('quick-item-name').value = '';
    document.getElementById('quick-item-quantity').value = '1';
    
    // Show modal
    document.getElementById('quick-add-modal').style.display = 'flex';
    
    // Focus name input
    setTimeout(() => document.getElementById('quick-item-name').focus(), 100);
}

function closeQuickAddModal() {
    document.getElementById('quick-add-modal').style.display = 'none';
}

function addIngredientToBagList() {
    const nameInput = document.getElementById('bag-ingredient-name');
    const qtyInput = document.getElementById('bag-ingredient-qty');
    
    const name = nameInput.value.trim();
    const quantity = parseInt(qtyInput.value) || 1;
    
    if (!name) {
        showToast('Please enter an ingredient name', 'error');
        return;
    }
    
    // Add to list
    bagIngredientsList.push({ name, quantity });
    
    // Clear inputs
    nameInput.value = '';
    qtyInput.value = '1';
    nameInput.focus();
    
    // Re-render list
    renderBagIngredientsList();
}

function removeIngredientFromBagList(index) {
    bagIngredientsList.splice(index, 1);
    renderBagIngredientsList();
}

function renderBagIngredientsList() {
    const container = document.getElementById('bag-ingredients-list');
    
    if (bagIngredientsList.length === 0) {
        container.innerHTML = '<p style="color: var(--text-secondary); font-style: italic; margin: 0;">No ingredients yet. Add some below.</p>';
        return;
    }
    
    container.innerHTML = bagIngredientsList.map((item, index) => `
        <div class="bag-ingredient-item">
            <span>• ${escapeHtml(item.name)} ×${item.quantity}</span>
            <button onclick="removeIngredientFromBagList(${index})">Remove</button>
        </div>
    `).join('');
}

async function deleteBag(bagId) {
    if (!confirm(`Are you sure you want to delete this bag and all items inside?`)) {
        return false;
    }
    
    try {
        const response = await fetch(`${API.bags}/${bagId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            showToast('Bag deleted successfully!');
            await renderCompartmentDetails(selectedCompartment);
            renderCompartmentsList();
            renderBags();
            return true;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to delete bag', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error deleting bag:', error);
        showToast('Failed to delete bag', 'error');
        return false;
    }
}

async function addItemToBag(bagId, itemName, quantity, showNotification = true) {
    try {
        const response = await fetch(`${API.bags}/${bagId}/items`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ item_name: itemName, quantity })
        });
        
        if (response.ok) {
            if (showNotification) {
                showToast(`${itemName} added to bag!`);
            }
            renderBags();
            return true;
        } else {
            const error = await response.json();
            if (showNotification) {
                showToast(error.error || 'Failed to add item to bag', 'error');
            }
            return false;
        }
    } catch (error) {
        console.error('Error adding item to bag:', error);
        if (showNotification) {
            showToast('Failed to add item to bag', 'error');
        }
        return false;
    }
}

async function removeBagItem(bagId, itemId) {
    try {
        const response = await fetch(`${API.bags}/${bagId}/items/${itemId}`, {
            method: 'DELETE'
        });
        
        if (response.ok) {
            showToast('Item removed from bag!');
            await renderCompartmentDetails(selectedCompartment);
            renderBags();
            return true;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to remove item', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error removing item from bag:', error);
        showToast('Failed to remove item', 'error');
        return false;
    }
}

async function moveBagToCompartment(bagId, newCompartment) {
    try {
        const response = await fetch(`${API.bags}/${bagId}`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ compartment: newCompartment })
        });
        
        if (response.ok) {
            showToast(`Bag moved to Shelf ${newCompartment}!`);
            await renderCompartmentDetails(selectedCompartment);
            renderCompartmentsList();
            renderBags();
            return true;
        } else {
            const error = await response.json();
            showToast(error.error || 'Failed to move bag', 'error');
            return false;
        }
    } catch (error) {
        console.error('Error moving bag:', error);
        showToast('Failed to move bag', 'error');
        return false;
    }
}

// Render functions
function renderCompartmentsList() {
    const container = document.getElementById('compartments-list');
    if (!container) return;
    
    container.innerHTML = '';
    
    for (let i = 1; i <= 7; i++) {
        const items = compartments[i] || [];
        const btn = document.createElement('button');
        btn.className = `compartment-btn ${i === selectedCompartment ? 'active' : ''}`;
        btn.onclick = () => selectCompartment(i);
        
        btn.innerHTML = `
            <div class="compartment-btn-header">
                <h3>Shelf ${i}</h3>
                <span class="compartment-count">${items.length}</span>
            </div>
            <div class="compartment-info">${items.length} item${items.length !== 1 ? 's' : ''}</div>
        `;
        
        container.appendChild(btn);
    }
}

function selectCompartment(num) {
    selectedCompartment = num;
    renderCompartmentsList();
    renderCompartmentDetails(num);
}

async function loadCompartmentData(num) {
    try {
        const response = await fetch(`${API.compartments}/${num}`);
        if (response.ok) {
            return await response.json();
        }
        return { items: [], bags: [] };
    } catch (error) {
        console.error('Error loading compartment:', error);
        return { items: [], bags: [] };
    }
}

function toggleBag(bagId) {
    const bagElement = document.getElementById(`bag-${bagId}`);
    if (bagElement) {
        bagElement.classList.toggle('expanded');
    }
}

async function renderCompartmentDetails(num) {
    const container = document.getElementById('compartment-details');
    if (!container) return;
    
    selectedCompartment = num;
    const data = await loadCompartmentData(num);
    const items = data.items || [];
    const bags = data.bags || [];
    
    // Create fridge-like layout
    container.innerHTML = `
        <div class="fridge-compartment">
            <div class="fridge-header">
                <h2>Shelf ${num}</h2>
                <div class="fridge-actions">
                    <button class="btn btn-primary" onclick="showQuickAddForm(${num})">+ Quick Add</button>
                    <button class="btn btn-primary" onclick="showAddBagForm(${num})">+ Add Bag</button>
                </div>
            </div>
            
            <div class="fridge-shelf">
                ${items.length === 0 && bags.length === 0 ? '<p class="empty-message" style="text-align: center; padding: 3rem;">This compartment is empty</p>' : ''}
                <div class="fridge-items-grid" id="fridge-items-grid-${num}">
                </div>
            </div>
        </div>
    `;
    
    const gridContainer = document.getElementById(`fridge-items-grid-${num}`);
    if (!gridContainer) return;
    
    // Render bags first (compact, collapsible)
    bags.forEach(bag => {
        const bagCard = document.createElement('div');
        bagCard.className = 'bag-compact';
        bagCard.id = `bag-${bag.id}`;
        
        const bagQuantity = bag.quantity || 1;
        
        const itemsList = bag.items.map(item => `
            <div class="bag-compact-item">
                <span>• ${escapeHtml(item.item_name)} ×${item.quantity}</span>
                <button class="btn-icon" onclick="removeBagItem(${bag.id}, ${item.id}); event.stopPropagation();">×</button>
            </div>
        `).join('');
        
        bagCard.innerHTML = `
            <div onclick="toggleBag(${bag.id})" style="cursor: pointer; padding: 0.25rem 0;">
                <div style="display: flex; align-items: center; justify-content: space-between;">
                    <div style="display: flex; align-items: center; gap: 0.5rem; flex: 1;">
                        <span class="bag-compact-name">🛍️ ${escapeHtml(bag.name)}</span>
                        <span class="bag-compact-count">${bag.items.length}</span>
                    </div>
                    <span class="bag-compact-expand-icon">▶</span>
                </div>
                <div style="display: flex; align-items: center; gap: 0.5rem; margin-top: 0.5rem;">
                    <button class="quantity-btn" onclick="updateBagQuantity(${bag.id}, ${bagQuantity - 1}); event.stopPropagation();" style="width: 36px; height: 36px;">−</button>
                    <span style="font-weight: 600; color: #000000; min-width: 40px; text-align: center;">×${bagQuantity}</span>
                    <button class="quantity-btn" onclick="updateBagQuantity(${bag.id}, ${bagQuantity + 1}); event.stopPropagation();" style="width: 36px; height: 36px;">+</button>
                </div>
            </div>
            <div class="bag-compact-contents">
                <div style="padding-top: 0.75rem; margin-top: 0.75rem; border-top: 1px solid rgba(0, 0, 0, 0.1);">
                    ${bag.items.length > 0 ? itemsList : '<p style="color: #6b7280; font-size: 0.875rem; margin: 0 0 0.75rem 0;">Empty bag - add items below</p>'}
                    <div style="display: flex; gap: 0.5rem; margin-top: 0.75rem;">
                        <input type="text" placeholder="Item" id="bag-${bag.id}-item-name" style="flex: 2; padding: 0.5rem; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 0.875rem;" onclick="event.stopPropagation();">
                        <input type="number" placeholder="Qty" min="1" value="1" id="bag-${bag.id}-item-qty" style="flex: 1; padding: 0.5rem; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 0.875rem;" onclick="event.stopPropagation();">
                    </div>
                    <div style="display: flex; gap: 0.5rem; margin-top: 0.5rem;">
                        <button class="btn btn-primary" onclick="addItemToBagHandler(${bag.id}); event.stopPropagation();" style="flex: 1; font-size: 0.875rem; padding: 0.5rem;">+ Add</button>
                        <button class="btn btn-danger" onclick="if(confirm('Delete this bag?')) deleteBag(${bag.id}); event.stopPropagation();" style="padding: 0.5rem 1rem; font-size: 0.875rem;">🗑</button>
                    </div>
                </div>
            </div>
        `;
        
        gridContainer.appendChild(bagCard);
    });
    
    // Render standalone items (compact cards)
    items.forEach(item => {
        const card = document.createElement('div');
        card.className = 'item-compact';
        card.innerHTML = `
            <div style="margin-bottom: 0.5rem;">
                <div class="item-compact-name">${escapeHtml(item.name)}</div>
                <div style="display: flex; align-items: center; gap: 0.5rem; margin-top: 0.5rem;">
                    <button class="quantity-btn" onclick="if(${item.quantity} > 1) changeQuantity(${item.id}, ${item.quantity - 1}, ${item.compartment})" style="width: 36px; height: 36px;">−</button>
                    <span style="font-weight: 600; color: #000000; min-width: 40px; text-align: center;">×${item.quantity}</span>
                    <button class="quantity-btn" onclick="changeQuantity(${item.id}, ${item.quantity + 1}, ${item.compartment})" style="width: 36px; height: 36px;">+</button>
                </div>
            </div>
            <div class="item-compact-actions" style="display: flex; gap: 0.5rem; margin-top: 0.75rem; padding-top: 0.75rem; border-top: 1px solid rgba(0, 0, 0, 0.1);">
                <button class="btn btn-danger" onclick="if(confirm('Delete ${escapeHtml(item.name)}?')) deleteIngredient(${item.id})" style="width: 100%; font-size: 0.875rem; padding: 0.5rem;">🗑 Delete</button>
            </div>
        `;
        
        gridContainer.appendChild(card);
    });
}

function renderAllItems() {
    const container = document.getElementById('all-items-list');
    if (!container) return;
    
    container.innerHTML = '';
    
    if (ingredients.length === 0) {
        container.innerHTML = '<p class="empty-message">No ingredients yet. Add some to get started!</p>';
        return;
    }
    
    ingredients.forEach(item => {
        const card = document.createElement('div');
        card.className = 'item-card';
        card.innerHTML = `
            <div class="item-card-header">
                <h3 class="item-card-title">${escapeHtml(item.name)}</h3>
            </div>
            <div style="margin-bottom: 1rem; color: var(--text-secondary); font-size: 0.875rem;">
                <span>Shelf ${item.compartment}</span>
                <span> • </span>
                <span>Added ${formatDate(item.created_at)}</span>
            </div>
            <div class="item-card-actions">
                <div class="quantity-controls">
                    <button class="quantity-btn" onclick="changeQuantity(${item.id}, ${item.quantity - 1}, ${item.compartment})">−</button>
                    <span class="quantity-display">×${item.quantity}</span>
                    <button class="quantity-btn" onclick="changeQuantity(${item.id}, ${item.quantity + 1}, ${item.compartment})">+</button>
                </div>
                <button class="btn btn-danger" onclick="deleteIngredient(${item.id})">🗑 Delete</button>
            </div>
        `;
        container.appendChild(card);
    });
}

// Overview View Functions
async function loadOverviewData() {
    try {
        const response = await fetch('/api/overview');
        if (response.ok) {
            overviewData = await response.json();
            console.log('Overview data loaded:', overviewData);
            return true;
        }
    } catch (error) {
        console.error('Error loading overview data:', error);
        showToast('Failed to load overview data', 'error');
    }
    return false;
}

async function renderOverviewView() {
    const content = document.getElementById('overview-content');
    if (!content) return;
    
    // Load data if not already loaded
    if (!overviewData) {
        const loaded = await loadOverviewData();
        if (!loaded) {
            content.innerHTML = '<p class="empty-message">Failed to load overview data</p>';
            return;
        }
    }
    
    // Render based on current mode
    if (overviewMode === 'grouped') {
        renderGroupedView();
    } else {
        renderAggregatedView();
    }
}

function renderGroupedView() {
    const content = document.getElementById('overview-content');
    if (!content || !overviewData) return;
    
    let html = '';
    
    // Iterate through all 7 shelves
    for (let shelfNum = 1; shelfNum <= 7; shelfNum++) {
        const shelfData = overviewData[String(shelfNum)];
        if (!shelfData) continue;
        
        const totalItems = shelfData.items.length + shelfData.bags.length;
        if (totalItems === 0) continue; // Skip empty shelves
        
        html += `
            <div class="overview-shelf-section">
                <h3 class="overview-shelf-header">Shelf ${shelfNum}</h3>
                <div class="overview-items-list">
        `;
        
        // Display bags first
        shelfData.bags.forEach(bag => {
            const itemCount = bag.item_count || (bag.items ? bag.items.length : 0);
            html += `
                <div class="overview-item-row overview-bag-item">
                    <span class="overview-item-icon">🛍️</span>
                    <span class="overview-item-name">${escapeHtml(bag.name)}</span>
                    <span class="overview-item-quantity">×${bag.quantity}</span>
                    <span class="overview-item-info">${itemCount} item${itemCount !== 1 ? 's' : ''}</span>
                </div>
            `;
        });
        
        // Display individual items
        shelfData.items.forEach(item => {
            html += `
                <div class="overview-item-row overview-ingredient-item">
                    <span class="overview-item-icon">📦</span>
                    <span class="overview-item-name">${escapeHtml(item.name)}</span>
                    <span class="overview-item-quantity">×${item.quantity}</span>
                </div>
            `;
        });
        
        html += `
                </div>
            </div>
        `;
    }
    
    if (html === '') {
        html = '<p class="empty-message">No items in any shelf</p>';
    }
    
    content.innerHTML = html;
}

function renderAggregatedView() {
    const content = document.getElementById('overview-content');
    if (!content || !overviewData) return;
    
    // Aggregate items and bags
    const aggregatedBags = {};
    const aggregatedItems = {};
    
    for (let shelfNum = 1; shelfNum <= 7; shelfNum++) {
        const shelfData = overviewData[String(shelfNum)];
        if (!shelfData) continue;
        
        // Aggregate bags by name
        shelfData.bags.forEach(bag => {
            const itemCount = bag.item_count || (bag.items ? bag.items.length : 0);
            if (!aggregatedBags[bag.name]) {
                aggregatedBags[bag.name] = {
                    name: bag.name,
                    totalQuantity: 0,
                    shelves: [],
                    itemCount: itemCount
                };
            }
            aggregatedBags[bag.name].totalQuantity += bag.quantity;
            aggregatedBags[bag.name].shelves.push(shelfNum);
        });
        
        // Aggregate items by name
        shelfData.items.forEach(item => {
            if (!aggregatedItems[item.name]) {
                aggregatedItems[item.name] = {
                    name: item.name,
                    totalQuantity: 0,
                    shelves: []
                };
            }
            aggregatedItems[item.name].totalQuantity += item.quantity;
            aggregatedItems[item.name].shelves.push(shelfNum);
        });
    }
    
    // Sort alphabetically
    const sortedBags = Object.values(aggregatedBags).sort((a, b) => a.name.localeCompare(b.name));
    const sortedItems = Object.values(aggregatedItems).sort((a, b) => a.name.localeCompare(b.name));
    
    let html = '<div class="overview-aggregated-list">';
    
    // Display bags
    if (sortedBags.length > 0) {
        html += '<h3 class="overview-category-header">Bags</h3>';
        sortedBags.forEach(bag => {
            const shelfCount = bag.shelves.length;
            const shelfText = shelfCount === 1 ? `Shelf ${bag.shelves[0]}` : `${shelfCount} shelves`;
            html += `
                <div class="overview-item-row overview-bag-item">
                    <span class="overview-item-icon">🛍️</span>
                    <span class="overview-item-name">${escapeHtml(bag.name)}</span>
                    <span class="overview-item-quantity">Total: ${bag.totalQuantity}</span>
                    <span class="overview-item-info">${shelfText} • ${bag.itemCount} items</span>
                </div>
            `;
        });
    }
    
    // Display items
    if (sortedItems.length > 0) {
        html += '<h3 class="overview-category-header">Individual Items</h3>';
        sortedItems.forEach(item => {
            const shelfCount = item.shelves.length;
            const shelfText = shelfCount === 1 ? `Shelf ${item.shelves[0]}` : `${shelfCount} shelves`;
            html += `
                <div class="overview-item-row overview-ingredient-item">
                    <span class="overview-item-icon">📦</span>
                    <span class="overview-item-name">${escapeHtml(item.name)}</span>
                    <span class="overview-item-quantity">Total: ${item.totalQuantity}</span>
                    <span class="overview-item-info">${shelfText}</span>
                </div>
            `;
        });
    }
    
    html += '</div>';
    
    if (sortedBags.length === 0 && sortedItems.length === 0) {
        html = '<p class="empty-message">No items in any shelf</p>';
    }
    
    content.innerHTML = html;
}

async function renderBags() {
    const container = document.getElementById('bags-container');
    if (!container) return;
    
    // Load all bags from all compartments
    try {
        const response = await fetch(API.bags);
        if (response.ok) {
            bags = await response.json();
        }
    } catch (error) {
        console.error('Error loading bags:', error);
    }
    
    container.innerHTML = '';
    
    if (bags.length === 0) {
        container.innerHTML = '<p class="empty-message">No bags yet. Add a bag when viewing a compartment!</p>';
        return;
    }
    
    bags.forEach(bag => {
        const card = document.createElement('div');
        card.className = 'bag-card';
        
        const itemsHtml = bag.items.length === 0 
            ? '<p class="empty-message" style="padding: 1rem;">No items in this bag</p>'
            : bag.items.map(item => `
                <div class="bag-item">
                    <span class="bag-item-text">• ${escapeHtml(item.item_name)} ×${item.quantity}</span>
                    <button class="btn-remove-item" onclick="removeBagItem(${bag.id}, ${item.id})">×</button>
                </div>
            `).join('');
        
        const bagQuantity = bag.quantity || 1;
        
        card.innerHTML = `
            <div class="bag-header">
                <h3 class="bag-title">🛍️ ${escapeHtml(bag.name)}</h3>
                <button class="btn btn-danger" onclick="deleteBag(${bag.id})">🗑</button>
            </div>
            ${bag.description ? `<p class="bag-description">${escapeHtml(bag.description)}</p>` : ''}
            <div style="display: flex; align-items: center; gap: 1rem; margin-bottom: 1rem;">
                <span style="background: #000000; color: white; padding: 0.25rem 0.75rem; border-radius: 20px; font-size: 0.875rem;">Shelf ${bag.compartment}</span>
                <div style="display: flex; align-items: center; gap: 0.5rem;">
                    <button class="quantity-btn" onclick="updateBagQuantity(${bag.id}, ${bagQuantity - 1})">−</button>
                    <span style="font-weight: 600; color: #000000;">×${bagQuantity}</span>
                    <button class="quantity-btn" onclick="updateBagQuantity(${bag.id}, ${bagQuantity + 1})">+</button>
                </div>
                <span style="color: var(--text-secondary); font-size: 0.875rem;">${bag.items.length} ingredient${bag.items.length !== 1 ? 's' : ''}</span>
            </div>
            <div class="bag-items">
                ${itemsHtml}
            </div>
            <div class="add-bag-item-form" data-bag-id="${bag.id}">
                <div class="autocomplete-container" style="flex: 2;">
                    <input type="text" placeholder="Start typing to search..." class="bag-item-name-input" data-bag-id="${bag.id}" autocomplete="off">
                    <div class="bag-item-autocomplete" data-bag-id="${bag.id}"></div>
                </div>
                <input type="number" placeholder="Qty" min="1" value="1" class="bag-item-qty-input" data-bag-id="${bag.id}">
                <button class="btn btn-primary" onclick="addItemToBagHandlerFromBagsView(event, ${bag.id})">+ Add</button>
            </div>
            <div class="bag-actions">
                <button class="btn btn-primary" onclick="moveBagHandler(${bag.id})" style="width: 100%;">Move to Different Shelf</button>
            </div>
        `;
        
        container.appendChild(card);
    });
    
    // Setup autocomplete for each bag's input after rendering
    bags.forEach(bag => {
        const nameInput = document.querySelector(`.bag-item-name-input[data-bag-id="${bag.id}"]`);
        const dropdown = document.querySelector(`.bag-item-autocomplete[data-bag-id="${bag.id}"]`);
        const qtyInput = document.querySelector(`.bag-item-qty-input[data-bag-id="${bag.id}"]`);
        
        if (nameInput && dropdown) {
            setupAutocompleteByElement(nameInput, dropdown, itemHistory, (item) => {
                nameInput.value = item;
                if (qtyInput) qtyInput.focus();
            });
        }
    });
}

// Setup autocomplete using actual element references instead of IDs
function setupAutocompleteByElement(input, dropdown, dataSource, onSelect) {
    if (!input || !dropdown) {
        console.warn('Autocomplete setup failed: input or dropdown not provided');
        return;
    }
    
    console.log(`Autocomplete setup by element with ${dataSource.length} items`);
    
    let selectedIndex = -1;
    
    input.addEventListener('input', () => {
        const value = input.value.trim().toLowerCase();
        
        // Show all items when empty or filter based on input
        let filtered;
        if (value.length === 0) {
            filtered = dataSource.slice(0, 10); // Show first 10 items
        } else {
            filtered = dataSource.filter(item => {
                if (typeof item === 'string') {
                    return item.toLowerCase().includes(value);
                } else {
                    return item.name.toLowerCase().includes(value);
                }
            });
        }
        
        if (filtered.length === 0) {
            dropdown.classList.remove('show');
            return;
        }
        
        // Render dropdown
        dropdown.innerHTML = filtered.map((item, index) => {
            if (typeof item === 'string') {
                return `<div class="autocomplete-item" data-index="${index}">
                    <div class="autocomplete-item-name">${escapeHtml(item)}</div>
                </div>`;
            } else {
                return `<div class="autocomplete-item" data-index="${index}">
                    <div class="autocomplete-item-name">${escapeHtml(item.name)}</div>
                    ${item.description ? `<div class="autocomplete-item-description">${escapeHtml(item.description)}</div>` : ''}
                </div>`;
            }
        }).join('');
        
        dropdown.classList.add('show');
        selectedIndex = -1;
        
        // Add click handlers
        dropdown.querySelectorAll('.autocomplete-item').forEach((el, index) => {
            el.addEventListener('click', () => {
                onSelect(filtered[index]);
                dropdown.classList.remove('show');
            });
        });
    });
    
    // Keyboard navigation
    input.addEventListener('keydown', (e) => {
        const items = dropdown.querySelectorAll('.autocomplete-item');
        
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            selectedIndex = Math.min(selectedIndex + 1, items.length - 1);
            updateSelection(items, selectedIndex);
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            selectedIndex = Math.max(selectedIndex - 1, 0);
            updateSelection(items, selectedIndex);
        } else if (e.key === 'Enter' && selectedIndex >= 0) {
            e.preventDefault();
            items[selectedIndex].click();
        } else if (e.key === 'Escape') {
            dropdown.classList.remove('show');
        }
    });
    
    // Show dropdown on focus if there's data
    input.addEventListener('focus', () => {
        if (dataSource.length > 0) {
            input.dispatchEvent(new Event('input'));
        }
    });
    
    // Close on click outside
    document.addEventListener('click', (e) => {
        if (!input.contains(e.target) && !dropdown.contains(e.target)) {
            dropdown.classList.remove('show');
        }
    });
}

// Event handlers
async function changeQuantity(id, newQuantity, compartment) {
    if (newQuantity < 1) {
        showToast('Quantity must be at least 1', 'error');
        return;
    }
    await updateIngredientQuantity(id, newQuantity, compartment);
}

// Handler for adding item to bag from "All Bags" view (uses event to find correct inputs)
async function addItemToBagHandlerFromBagsView(event, bagId) {
    console.log('addItemToBagHandlerFromBagsView called with bagId:', bagId);
    
    // Find the form container that contains the clicked button
    const form = event.target.closest('.add-bag-item-form');
    
    if (!form) {
        console.error('Form container not found');
        showToast('Error: Form not found', 'error');
        return;
    }
    
    // Find inputs within this specific form
    const nameInput = form.querySelector('.bag-item-name-input');
    const qtyInput = form.querySelector('.bag-item-qty-input');
    
    console.log('Found inputs in form:', {
        form: form,
        nameInput: nameInput,
        nameInputValue: nameInput ? nameInput.value : 'NOT FOUND',
        qtyInput: qtyInput,
        qtyInputValue: qtyInput ? qtyInput.value : 'NOT FOUND'
    });
    
    if (!nameInput || !qtyInput) {
        console.error('Input elements not found in form for bag', bagId);
        showToast('Error: Form elements not found', 'error');
        return;
    }
    
    const name = nameInput.value.trim();
    const quantity = parseInt(qtyInput.value) || 1;
    
    console.log('Processed values:', {bagId, name, nameLength: name.length, quantity});
    
    if (!name) {
        console.error('Name is empty. Original value:', nameInput.value);
        showToast('Please enter an item name', 'error');
        return;
    }
    
    const success = await addItemToBag(bagId, name, quantity);
    if (success) {
        nameInput.value = '';
        qtyInput.value = '1';
        await renderBags();
    }
}

// Handler for adding item to bag from compartment view (still uses IDs)
async function addItemToBagHandler(bagId) {
    console.log('addItemToBagHandler called with bagId:', bagId);
    
    const nameInput = document.getElementById(`bag-${bagId}-item-name`);
    const qtyInput = document.getElementById(`bag-${bagId}-item-qty`);
    
    console.log('Input elements:', {
        nameInput: nameInput,
        nameInputValue: nameInput ? nameInput.value : 'NOT FOUND',
        qtyInput: qtyInput,
        qtyInputValue: qtyInput ? qtyInput.value : 'NOT FOUND'
    });
    
    if (!nameInput || !qtyInput) {
        console.error('Input elements not found for bag', bagId);
        showToast('Error: Form elements not found', 'error');
        return;
    }
    
    const name = nameInput.value.trim();
    const quantity = parseInt(qtyInput.value) || 1;
    
    console.log('Processed values:', {bagId, name, nameLength: name.length, quantity});
    
    if (!name) {
        console.error('Name is empty. Original value:', nameInput.value);
        showToast('Please enter an item name', 'error');
        return;
    }
    
    const success = await addItemToBag(bagId, name, quantity);
    if (success) {
        nameInput.value = '';
        qtyInput.value = '1';
        await renderCompartmentDetails(selectedCompartment);
    }
}

async function moveBagHandler(bagId) {
    const newCompartment = prompt('Move bag to which shelf? (1-7):');
    if (!newCompartment) return;
    
    const compartment = parseInt(newCompartment);
    if (isNaN(compartment) || compartment < 1 || compartment > 7) {
        showToast('Invalid shelf number', 'error');
        return;
    }
    
    await moveBagToCompartment(bagId, compartment);
}

// Initialize app
document.addEventListener('DOMContentLoaded', () => {
    console.log('App initializing...');
    
    // Load initial data
    loadAllData();
    
    // Setup navigation
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
            const view = btn.dataset.view;
            switchView(view);
        });
    });
    
    // Setup overview toggle buttons
    document.querySelectorAll('.overview-toggle-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.dataset.mode;
            overviewMode = mode;
            
            // Update button states
            document.querySelectorAll('.overview-toggle-btn').forEach(b => {
                b.classList.remove('active');
            });
            btn.classList.add('active');
            
            // Re-render with new mode
            if (overviewMode === 'grouped') {
                renderGroupedView();
            } else {
                renderAggregatedView();
            }
        });
    });
    
    // Setup quick add form
    const quickAddForm = document.getElementById('quick-add-form');
    if (quickAddForm) {
        quickAddForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const name = document.getElementById('quick-item-name').value.trim();
            const quantity = parseInt(document.getElementById('quick-item-quantity').value) || 1;
            
            if (!name) {
                showToast('Please enter an item name', 'error');
                return;
            }
            
            const success = await addIngredient(name, quantity, currentQuickAddCompartment);
            if (success) {
                closeQuickAddModal();
            }
        });
    }
    
    // Create Bag form
    const createBagForm = document.getElementById('create-bag-form');
    if (createBagForm) {
        createBagForm.addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const name = document.getElementById('new-bag-name').value.trim();
            const description = document.getElementById('new-bag-description').value.trim();
            const quantity = parseInt(document.getElementById('new-bag-quantity').value) || 1;
            
            if (!name) {
                showToast('Please enter a bag name', 'error');
                return;
            }
            
            if (quantity < 1) {
                showToast('Quantity must be at least 1', 'error');
                return;
            }
            
            // Create one bag with the specified quantity
            const success = await createBag(name, description, currentBagCompartment, bagIngredientsList, quantity);
            if (success) {
                showToast(`Bag created with quantity ${quantity}!`);
                closeCreateBagModal();
            }
        });
    }
    
    // Allow pressing Enter in bag ingredient input to add ingredient
    const bagIngredientInput = document.getElementById('bag-ingredient-name');
    if (bagIngredientInput) {
        bagIngredientInput.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                addIngredientToBagList();
            }
        });
    }
    
    // Load history and setup autocomplete
    loadItemHistory().then(() => {
        // Quick add item autocomplete
        setupAutocomplete('quick-item-name', 'quick-item-autocomplete', itemHistory, (item) => {
            document.getElementById('quick-item-name').value = item;
        });
        
        // Bag ingredient autocomplete
        setupAutocomplete('bag-ingredient-name', 'bag-ingredient-autocomplete', itemHistory, (item) => {
            document.getElementById('bag-ingredient-name').value = item;
            document.getElementById('bag-ingredient-qty').focus();
        });
    });
    
    loadBagHistory().then(() => {
        setupAutocomplete('new-bag-name', 'bag-name-autocomplete', bagHistory, (bagTemplate) => {
            document.getElementById('new-bag-name').value = bagTemplate.name;
            document.getElementById('new-bag-description').value = bagTemplate.description || '';
            
            // Load items from template
            bagIngredientsList = bagTemplate.items.map(item => ({
                name: item.item_name,
                quantity: item.quantity
            }));
            renderBagIngredientsList();
            
            showToast(`Loaded template "${bagTemplate.name}" with ${bagTemplate.items.length} items`);
        });
    });
    
    console.log('App initialized successfully');
});
