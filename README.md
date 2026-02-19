# Fridge Inventory Server

A mobile-friendly web app to manage your fridge inventory. Track ingredients and bags across 7 shelves, with a full overview of everything inside.

## Features

- **Fridge View** – Browse items and bags per shelf
- **Overview** – See all shelves at a glance, grouped or aggregated
- **All Items** – List all individual ingredients across the fridge
- **All Bags** – Manage multi-ingredient bags stored in the fridge
- Mobile-optimized UI (works on iPhone and Android)

## Setup

### 1. Clone the repository

```bash
git clone <your-repo-url>
cd fridge-server
```

### 2. Create a virtual environment (recommended)

```bash
python -m venv venv
```

Activate it:
- **Windows**: `venv\Scripts\activate`
- **Mac/Linux**: `source venv/bin/activate`

### 3. Install dependencies

```bash
pip install -r requirements.txt
```

### 4. Run the server

```bash
python app.py
```

The app will be available at `http://localhost:5000`

To access it from other devices on the same network, find your local IP address and open `http://<your-ip>:5000` on your phone.

## Project Structure

```
├── app.py              # Flask backend + SQLite database logic
├── requirements.txt    # Python dependencies
├── templates/
│   └── index.html      # Main HTML page
└── static/
    ├── css/
    │   └── styles.css  # All styles (desktop + mobile)
    └── js/
        └── app.js      # Frontend logic
```

## Notes

- The database (`data.db`) is created automatically on first run — it is not included in the repository.
- All fridge data is stored locally in the SQLite database file.
