from flask import Flask, jsonify, request, render_template
import sqlite3
from datetime import datetime
import os

app = Flask(__name__)

# Disable caching for development
app.config['SEND_FILE_MAX_AGE_DEFAULT'] = 0

@app.after_request
def add_header(response):
    """Add headers to prevent caching"""
    response.headers['Cache-Control'] = 'no-store, no-cache, must-revalidate, post-check=0, pre-check=0, max-age=0'
    response.headers['Pragma'] = 'no-cache'
    response.headers['Expires'] = '-1'
    return response

# Database configuration
DB_PATH = 'data.db'

# Database helper functions
def get_db():
    """Create a database connection"""
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA foreign_keys = ON')
    return conn

def execute(query, params=()):
    """Execute a query that modifies the database"""
    conn = get_db()
    try:
        cursor = conn.cursor()
        cursor.execute(query, params)
        conn.commit()
        return cursor.lastrowid
    finally:
        conn.close()

def query_one(query, params=()):
    """Execute a query and return one result"""
    conn = get_db()
    try:
        cursor = conn.cursor()
        cursor.execute(query, params)
        result = cursor.fetchone()
        return dict(result) if result else None
    finally:
        conn.close()

def query_all(query, params=()):
    """Execute a query and return all results"""
    conn = get_db()
    try:
        cursor = conn.cursor()
        cursor.execute(query, params)
        results = cursor.fetchall()
        return [dict(row) for row in results]
    finally:
        conn.close()

def init_db():
    """Initialize the database with schema"""
    conn = get_db()
    try:
        cursor = conn.cursor()
        
        # Create items table (for standalone items in compartments)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 1,
                compartment INTEGER DEFAULT 1 CHECK(compartment BETWEEN 1 AND 7),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')
        
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_items_compartment ON items(compartment)')
        
        # Create bags table (bags that are IN compartments)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS bags (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT,
                quantity INTEGER NOT NULL DEFAULT 1,
                compartment INTEGER DEFAULT 1 CHECK(compartment BETWEEN 1 AND 7),
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        ''')
        
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_bags_compartment ON bags(compartment)')
        
        # Create bag_items table (ingredients inside a bag)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS bag_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bag_id INTEGER NOT NULL,
                item_name TEXT NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 1,
                FOREIGN KEY (bag_id) REFERENCES bags(id) ON DELETE CASCADE
            )
        ''')
        
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_bag_items_bag_id ON bag_items(bag_id)')
        
        # Create item_history table (persistent record of all items ever created)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS item_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                created_at TEXT NOT NULL
            )
        ''')
        
        # Create bag_history table (persistent record of all bags ever created)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS bag_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                description TEXT,
                created_at TEXT NOT NULL
            )
        ''')
        
        # Create bag_history_items table (items template for each bag in history)
        cursor.execute('''
            CREATE TABLE IF NOT EXISTS bag_history_items (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                bag_history_id INTEGER NOT NULL,
                item_name TEXT NOT NULL,
                quantity INTEGER NOT NULL DEFAULT 1,
                FOREIGN KEY (bag_history_id) REFERENCES bag_history(id) ON DELETE CASCADE
            )
        ''')
        
        cursor.execute('CREATE INDEX IF NOT EXISTS idx_bag_history_items_bag_id ON bag_history_items(bag_history_id)')
        
        # Migration: Update CHECK constraints to support 7 shelves
        # Check if we need to migrate by testing if shelf 7 is allowed
        try:
            cursor.execute("INSERT INTO items (name, quantity, compartment, created_at, updated_at) VALUES ('__test__', 1, 7, '2024-01-01T00:00:00Z', '2024-01-01T00:00:00Z')")
            cursor.execute("DELETE FROM items WHERE name = '__test__'")
        except sqlite3.IntegrityError:
            # Need to migrate - recreate tables with new constraints
            print("Migrating database to support 7 shelves...")
            
            # Backup items
            cursor.execute("ALTER TABLE items RENAME TO items_old")
            cursor.execute('''
                CREATE TABLE items (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    quantity INTEGER NOT NULL DEFAULT 1,
                    compartment INTEGER DEFAULT 1 CHECK(compartment BETWEEN 1 AND 7),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
            ''')
            cursor.execute("INSERT INTO items SELECT * FROM items_old")
            cursor.execute("DROP TABLE items_old")
            cursor.execute('CREATE INDEX IF NOT EXISTS idx_items_compartment ON items(compartment)')
            
            # Backup bags
            cursor.execute("ALTER TABLE bags RENAME TO bags_old")
            cursor.execute('''
                CREATE TABLE bags (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    description TEXT,
                    quantity INTEGER NOT NULL DEFAULT 1,
                    compartment INTEGER DEFAULT 1 CHECK(compartment BETWEEN 1 AND 7),
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
            ''')
            cursor.execute("INSERT INTO bags SELECT * FROM bags_old")
            cursor.execute("DROP TABLE bags_old")
            
            print("Migration completed successfully!")
        
        conn.commit()
    finally:
        conn.close()

def get_timestamp():
    """Get current timestamp in ISO 8601 format with Z suffix"""
    return datetime.utcnow().strftime('%Y-%m-%dT%H:%M:%SZ')

# Initialize database on startup
init_db()

# Error handlers
@app.errorhandler(400)
def bad_request(error):
    return jsonify({'error': str(error), 'code': 400}), 400

@app.errorhandler(404)
def not_found(error):
    return jsonify({'error': 'Resource not found', 'code': 404}), 404

@app.errorhandler(500)
def internal_error(error):
    return jsonify({'error': 'Internal server error', 'code': 500}), 500

# Routes

@app.route('/')
def index():
    """Serve the main HTML page"""
    return render_template('index.html')

# Items API

@app.route('/api/items', methods=['GET'])
def get_items():
    """Get all items"""
    items = query_all('SELECT * FROM items ORDER BY created_at DESC')
    return jsonify(items)

@app.route('/api/items', methods=['POST'])
def create_item():
    """Create a new item"""
    data = request.get_json()
    
    # Validation
    if not data or 'name' not in data or not data['name'].strip():
        return jsonify({'error': 'Name is required', 'code': 400}), 400
    
    name = data['name'].strip()
    quantity = data.get('quantity', 1)
    compartment = data.get('compartment', 1)
    
    # Validate quantity
    try:
        quantity = int(quantity)
        if quantity < 0:
            return jsonify({'error': 'Quantity must be >= 0', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid quantity', 'code': 400}), 400
    
    # Validate compartment
    try:
        compartment = int(compartment)
        if compartment < 1 or compartment > 7:
            return jsonify({'error': 'Shelf must be between 1 and 7', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid compartment', 'code': 400}), 400
    
    timestamp = get_timestamp()
    item_id = execute(
        'INSERT INTO items (name, quantity, compartment, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
        (name, quantity, compartment, timestamp, timestamp)
    )
    
    # Add to history (ignore if already exists)
    try:
        execute(
            'INSERT OR IGNORE INTO item_history (name, created_at) VALUES (?, ?)',
            (name, timestamp)
        )
    except Exception as e:
        print(f"Warning: Failed to add item to history: {e}")
    
    item = query_one('SELECT * FROM items WHERE id = ?', (item_id,))
    return jsonify(item), 201

@app.route('/api/items/<int:item_id>', methods=['GET'])
def get_item(item_id):
    """Get single item by ID"""
    item = query_one('SELECT * FROM items WHERE id = ?', (item_id,))
    if not item:
        return jsonify({'error': 'Item not found', 'code': 404}), 404
    return jsonify(item)

@app.route('/api/items/<int:item_id>', methods=['PUT'])
def update_item(item_id):
    """Update an item"""
    # Check if item exists
    item = query_one('SELECT * FROM items WHERE id = ?', (item_id,))
    if not item:
        return jsonify({'error': 'Item not found', 'code': 404}), 404
    
    data = request.get_json()
    if not data:
        return jsonify({'error': 'No data provided', 'code': 400}), 400
    
    name = data.get('name', item['name']).strip()
    quantity = data.get('quantity', item['quantity'])
    compartment = data.get('compartment', item['compartment'])
    
    # Validation
    if not name:
        return jsonify({'error': 'Name cannot be empty', 'code': 400}), 400
    
    try:
        quantity = int(quantity)
        if quantity < 0:
            return jsonify({'error': 'Quantity must be >= 0', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid quantity', 'code': 400}), 400
    
    try:
        compartment = int(compartment)
        if compartment < 1 or compartment > 7:
            return jsonify({'error': 'Shelf must be between 1 and 7', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid compartment', 'code': 400}), 400
    
    timestamp = get_timestamp()
    execute(
        'UPDATE items SET name = ?, quantity = ?, compartment = ?, updated_at = ? WHERE id = ?',
        (name, quantity, compartment, timestamp, item_id)
    )
    
    updated_item = query_one('SELECT * FROM items WHERE id = ?', (item_id,))
    return jsonify(updated_item)

@app.route('/api/items/<int:item_id>', methods=['DELETE'])
def delete_item(item_id):
    """Delete an item"""
    item = query_one('SELECT * FROM items WHERE id = ?', (item_id,))
    if not item:
        return jsonify({'error': 'Item not found', 'code': 404}), 404
    
    execute('DELETE FROM items WHERE id = ?', (item_id,))
    return jsonify({'deleted': item_id})

# Compartments API

@app.route('/api/overview', methods=['GET'])
def get_overview():
    """Get all items and bags from all compartments for overview page"""
    overview_data = {}
    
    for i in range(1, 8):  # 7 shelves
        items = query_all('SELECT * FROM items WHERE compartment = ? ORDER BY name ASC', (i,))
        bags = query_all('SELECT * FROM bags WHERE compartment = ? ORDER BY name ASC', (i,))
        
        # Get bag items for each bag
        bags_with_items = []
        for bag in bags:
            bag_items = query_all('SELECT * FROM bag_items WHERE bag_id = ?', (bag['id'],))
            bag_dict = dict(bag)
            bag_dict['items'] = [dict(item) for item in bag_items]
            bag_dict['item_count'] = len(bag_items)
            bags_with_items.append(bag_dict)
        
        overview_data[str(i)] = {
            'items': [dict(item) for item in items],
            'bags': bags_with_items
        }
    
    return jsonify(overview_data)

@app.route('/api/compartments', methods=['GET'])
def get_compartments_summary():
    """Get summary of all compartments (only standalone items count)"""
    summary = []
    for i in range(1, 7):
        items_count = query_one('SELECT COUNT(*) as count FROM items WHERE compartment = ?', (i,))
        summary.append({'number': i, 'count': items_count['count']})
    return jsonify(summary)

@app.route('/api/compartments/<int:compartment_num>', methods=['GET'])
def get_compartment(compartment_num):
    """Get all items and bags in a specific compartment"""
    if compartment_num < 1 or compartment_num > 7:
        return jsonify({'error': 'Shelf must be between 1 and 7', 'code': 400}), 400
    
    items = query_all('SELECT * FROM items WHERE compartment = ? ORDER BY created_at DESC', (compartment_num,))
    bags = query_all('SELECT * FROM bags WHERE compartment = ? ORDER BY created_at DESC', (compartment_num,))
    
    # Add items to each bag
    for bag in bags:
        bag['items'] = query_all('SELECT * FROM bag_items WHERE bag_id = ?', (bag['id'],))
    
    return jsonify({
        'compartment': compartment_num,
        'items': items,
        'bags': bags,
        'count': len(items) + len(bags)
    })

# Bags API

@app.route('/api/bags', methods=['GET'])
def get_bags():
    """Get all bags with their items"""
    bags = query_all('SELECT * FROM bags ORDER BY created_at DESC')
    
    for bag in bags:
        items = query_all('SELECT * FROM bag_items WHERE bag_id = ?', (bag['id'],))
        bag['items'] = items
    
    return jsonify(bags)

@app.route('/api/bags', methods=['POST'])
def create_bag():
    """Create a new bag in a compartment"""
    data = request.get_json()
    
    if not data or 'name' not in data or not data['name'].strip():
        return jsonify({'error': 'Name is required', 'code': 400}), 400
    
    name = data['name'].strip()
    description = data.get('description', '').strip()
    compartment = data.get('compartment', 1)
    quantity = data.get('quantity', 1)
    
    # Validate compartment
    try:
        compartment = int(compartment)
        if compartment < 1 or compartment > 7:
            return jsonify({'error': 'Shelf must be between 1 and 7', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid compartment', 'code': 400}), 400
    
    # Validate quantity
    try:
        quantity = int(quantity)
        if quantity < 1:
            return jsonify({'error': 'Quantity must be at least 1', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid quantity', 'code': 400}), 400
    
    timestamp = get_timestamp()
    bag_id = execute(
        'INSERT INTO bags (name, description, quantity, compartment, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        (name, description, quantity, compartment, timestamp, timestamp)
    )
    
    # Add to bag_history (update if already exists to keep latest description)
    try:
        # Check if bag already exists in history
        existing_history = query_one('SELECT id FROM bag_history WHERE name = ?', (name,))
        if existing_history:
            # Update description if bag name already in history
            execute(
                'UPDATE bag_history SET description = ? WHERE name = ?',
                (description, name)
            )
            bag_history_id = existing_history['id']
        else:
            # Insert new bag to history
            bag_history_id = execute(
                'INSERT INTO bag_history (name, description, created_at) VALUES (?, ?, ?)',
                (name, description, timestamp)
            )
    except Exception as e:
        print(f"Warning: Failed to add bag to history: {e}")
    
    bag = query_one('SELECT * FROM bags WHERE id = ?', (bag_id,))
    bag['items'] = []
    return jsonify(bag), 201

@app.route('/api/bags/<int:bag_id>', methods=['GET'])
def get_bag(bag_id):
    """Get single bag with items"""
    bag = query_one('SELECT * FROM bags WHERE id = ?', (bag_id,))
    if not bag:
        return jsonify({'error': 'Bag not found', 'code': 404}), 404
    
    items = query_all('SELECT * FROM bag_items WHERE bag_id = ?', (bag_id,))
    bag['items'] = items
    return jsonify(bag)

@app.route('/api/bags/<int:bag_id>', methods=['PUT'])
def update_bag(bag_id):
    """Update bag name/description/compartment/quantity"""
    bag = query_one('SELECT * FROM bags WHERE id = ?', (bag_id,))
    if not bag:
        return jsonify({'error': 'Bag not found', 'code': 404}), 404
    
    data = request.get_json()
    if not data:
        return jsonify({'error': 'No data provided', 'code': 400}), 400
    
    name = data.get('name', bag['name']).strip()
    description = data.get('description', bag['description'] or '').strip()
    compartment = data.get('compartment', bag['compartment'])
    quantity = data.get('quantity', bag.get('quantity', 1))
    
    if not name:
        return jsonify({'error': 'Name cannot be empty', 'code': 400}), 400
    
    # Validate compartment if provided
    try:
        compartment = int(compartment)
        if compartment < 1 or compartment > 7:
            return jsonify({'error': 'Shelf must be between 1 and 7', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid compartment', 'code': 400}), 400
    
    # Validate quantity
    try:
        quantity = int(quantity)
        if quantity < 1:
            return jsonify({'error': 'Quantity must be at least 1', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid quantity', 'code': 400}), 400
    
    timestamp = get_timestamp()
    execute(
        'UPDATE bags SET name = ?, description = ?, quantity = ?, compartment = ?, updated_at = ? WHERE id = ?',
        (name, description, quantity, compartment, timestamp, bag_id)
    )
    
    updated_bag = query_one('SELECT * FROM bags WHERE id = ?', (bag_id,))
    items = query_all('SELECT * FROM bag_items WHERE bag_id = ?', (bag_id,))
    updated_bag['items'] = items
    return jsonify(updated_bag)

@app.route('/api/bags/<int:bag_id>', methods=['DELETE'])
def delete_bag(bag_id):
    """Delete bag (cascades to bag_items)"""
    bag = query_one('SELECT * FROM bags WHERE id = ?', (bag_id,))
    if not bag:
        return jsonify({'error': 'Bag not found', 'code': 404}), 404
    
    execute('DELETE FROM bags WHERE id = ?', (bag_id,))
    return jsonify({'deleted': bag_id})

@app.route('/api/bags/<int:bag_id>/items', methods=['POST'])
def add_bag_item(bag_id):
    """Add item to a bag"""
    bag = query_one('SELECT * FROM bags WHERE id = ?', (bag_id,))
    if not bag:
        return jsonify({'error': 'Bag not found', 'code': 404}), 404
    
    data = request.get_json()
    if not data or 'item_name' not in data or not data['item_name'].strip():
        return jsonify({'error': 'item_name is required', 'code': 400}), 400
    
    item_name = data['item_name'].strip()
    quantity = data.get('quantity', 1)
    
    try:
        quantity = int(quantity)
        if quantity < 1:
            return jsonify({'error': 'Quantity must be >= 1', 'code': 400}), 400
    except (ValueError, TypeError):
        return jsonify({'error': 'Invalid quantity', 'code': 400}), 400
    
    item_id = execute(
        'INSERT INTO bag_items (bag_id, item_name, quantity) VALUES (?, ?, ?)',
        (bag_id, item_name, quantity)
    )
    
    # Also add to bag_history_items (update template)
    try:
        # Find the bag_history_id for this bag name
        bag_history = query_one('SELECT id FROM bag_history WHERE name = ?', (bag['name'],))
        if bag_history:
            # Check if this item already exists in the history
            existing_item = query_one(
                'SELECT id FROM bag_history_items WHERE bag_history_id = ? AND item_name = ?',
                (bag_history['id'], item_name)
            )
            if existing_item:
                # Update quantity
                execute(
                    'UPDATE bag_history_items SET quantity = ? WHERE id = ?',
                    (quantity, existing_item['id'])
                )
            else:
                # Insert new item
                execute(
                    'INSERT INTO bag_history_items (bag_history_id, item_name, quantity) VALUES (?, ?, ?)',
                    (bag_history['id'], item_name, quantity)
                )
    except Exception as e:
        print(f"Warning: Failed to add item to bag history: {e}")
    
    # Also add item name to item_history
    try:
        timestamp = get_timestamp()
        execute(
            'INSERT OR IGNORE INTO item_history (name, created_at) VALUES (?, ?)',
            (item_name, timestamp)
        )
    except Exception as e:
        print(f"Warning: Failed to add item to history: {e}")
    
    item = query_one('SELECT * FROM bag_items WHERE id = ?', (item_id,))
    return jsonify(item), 201

@app.route('/api/bags/<int:bag_id>/items/<int:item_id>', methods=['DELETE'])
def delete_bag_item(bag_id, item_id):
    """Remove item from bag"""
    item = query_one('SELECT * FROM bag_items WHERE id = ? AND bag_id = ?', (item_id, bag_id))
    if not item:
        return jsonify({'error': 'Item not found in bag', 'code': 404}), 404
    
    execute('DELETE FROM bag_items WHERE id = ?', (item_id,))
    return jsonify({'deleted': item_id})


@app.route('/api/history/items', methods=['GET'])
def get_item_history():
    """Get unique item names from history"""
    items = query_all('SELECT name FROM item_history ORDER BY name ASC')
    names = [item['name'] for item in items]
    return jsonify(names)

@app.route('/api/history/bags', methods=['GET'])
def get_bag_history():
    """Get bag templates from history"""
    bags = query_all('SELECT id, name, description FROM bag_history ORDER BY name ASC')
    templates = []
    for bag in bags:
        # Get items from bag_history_items
        items = query_all('SELECT item_name, quantity FROM bag_history_items WHERE bag_history_id = ?', (bag['id'],))
        templates.append({
            'name': bag['name'],
            'description': bag['description'],
            'items': items
        })
    return jsonify(templates)

if __name__ == '__main__':
    print("Starting Fridge Inventory Server on http://0.0.0.0:5000")
    app.run(host='0.0.0.0', port=5000, debug=True)
