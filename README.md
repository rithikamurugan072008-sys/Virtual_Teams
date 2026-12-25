# TeamPulse – Team Availability Tracker

A full-stack real-time team availability and collaboration dashboard built with **Python**, **Flask**, **SQLite**, **HTML5**, **CSS3**, and **Vanilla JavaScript**.

Every availability toggle communicates with the Flask REST API and persists changes in SQLite. The **server/database is always the single source of truth**—if a `PATCH` request fails, the UI automatically restores the previous toggle state, card color, and counts, and shows an error toast.

---

## Project Overview

TeamPulse helps engineering teams quickly see who is available and ready to collaborate. It displays dynamic statistics, searchable and filterable team member cards with profile avatars (and automatic initials fallbacks), smooth animated toggles with loading states, and full database persistence across server restarts.

---

## Features

- **Server-Verified Availability Toggles**: Disables the switch and displays a loading spinner while waiting for Flask + SQLite confirmation; rolls back cleanly on any failure.
- **SQLite Persistence**: Stores all team availability states in `instance/team.db` using parameterized SQL queries.
- **Live Dynamic Statistics**: Total Members, Available, Unavailable, Availability Rate (`%`), and hero progress bar calculated dynamically from the API response.
- **Search & Filtering**: Instant frontend search by member name or role, plus `All`, `Available`, and `Unavailable` filter tabs with live counts.
- **Professional Avatars with Fallback**: Circular member avatars (`object-fit: cover`) with automatic initials fallback if an image fails to load.
- **Toast Notifications**: Reusable success (green), error (red), and loading (blue) toast notifications with auto-dismiss.
- **Responsive Design**: 4-column desktop, 3-column laptop, 2-column tablet, and 1-column mobile layout tested from `320px` to `1440px` with zero horizontal scrolling.
- **API & Architecture Section**: Clean built-in documentation and request-flow diagram directly below the dashboard.

---

## Technologies

- **Backend**: Python 3, Flask 3.1
- **Database**: SQLite 3 (via Python standard library `sqlite3`)
- **Frontend**: HTML5, CSS3, Vanilla JavaScript (Fetch API)
- **Design**: Inter font, indigo/purple/blue gradient theme, subtle emerald/slate status states

---

## Project Structure

```text
team-pulse/
│
├── app.py                  # Flask server, routes, validation & JSON error handlers
├── database.py             # SQLite connection, schema init, seed data & queries
├── requirements.txt        # Python dependencies
├── README.md               # Project documentation
├── .gitignore
│
├── instance/
│   └── team.db             # Auto-created SQLite database with 8 sample members
│
├── templates/
│   └── index.html          # Main dashboard template
│
└── static/
    ├── css/
    │   └── style.css       # Responsive theme, card states, toggle & toast styles
    ├── js/
    │   └── app.js          # Fetch API, strict rollback toggle, search & filters
    └── images/             # Hero collaboration illustration & member avatars
```

---

## Installation

1. Navigate to the project folder:

   ```bash
   cd team-pulse
   ```

2. Create a virtual environment:

   ```bash
   python -m venv venv
   ```

3. Activate the virtual environment:

   - **Windows (PowerShell):**
     ```powershell
     .\venv\Scripts\Activate.ps1
     ```
   - **Windows (CMD):**
     ```cmd
     venv\Scripts\activate.bat
     ```
   - **macOS / Linux:**
     ```bash
     source venv/bin/activate
     ```

4. Install dependencies:

   ```bash
   pip install -r requirements.txt
   ```

5. Run the Flask server:

   ```bash
   python app.py
   ```

6. Open your browser at:

   ```text
   http://127.0.0.1:5000
   ```

---

## API Documentation

### `GET /members`

Returns all team members ordered by `id`.

**Example Response (`200 OK`)**

```json
{
  "success": true,
  "members": [
    {
      "id": 1,
      "name": "Rithika",
      "role": "Full Stack Developer",
      "available": true
    },
    {
      "id": 5,
      "name": "John",
      "role": "Database Developer",
      "available": false
    }
  ]
}
```

### `PATCH /members/<id>`

Updates the availability status of a specific member. Only strict JSON booleans (`true` / `false`) are accepted.

**Example Request**

```bash
curl -X PATCH http://127.0.0.1:5000/members/1 \
  -H "Content-Type: application/json" \
  -d "{\"available\": false}"
```

**Success Response (`200 OK`)**

```json
{
  "success": true,
  "member": {
    "id": 1,
    "name": "Rithika",
    "role": "Full Stack Developer",
    "available": false
  }
}
```

**Member Not Found (`404 Not Found`)**

```json
{
  "success": false,
  "error": "Member not found"
}
```

**Invalid Availability Value (`400 Bad Request`)**

```json
{
  "success": false,
  "error": "Availability must be true or false"
}
```

---

## Database

Table: `members` (stored in `instance/team.db`)

| Field     | Type    | Description                                  |
| --------- | ------- | -------------------------------------------- |
| id        | INTEGER | Unique member ID (primary key, auto-incr.)   |
| name      | TEXT    | Member name                                  |
| role      | TEXT    | Member role                                  |
| available | INTEGER | Availability status (`1` = true, `0` = false)|

On first startup, 8 sample team members are automatically seeded only if the table is empty, so restarts preserve all updates.

---

## Testing

- ☑ Members load from database
- ☑ Toggle updates database
- ☑ Refresh preserves availability
- ☑ Available count is correct
- ☑ Failed PATCH restores previous state
- ☑ Unknown member returns 404
- ☑ Mobile layout works
- ☑ Desktop layout works

---

## Screenshots

### Desktop Screenshot

<!-- Replace with your desktop screenshot path, e.g. ![Desktop View](docs/desktop.png) -->
> _Placeholder: Insert desktop dashboard screenshot (`1440px` view) here._

### Mobile Screenshot

<!-- Replace with your mobile screenshot path, e.g. ![Mobile View](docs/mobile.png) -->
> _Placeholder: Insert mobile responsive screenshot (`375px` view) here._

### Error State

<!-- Replace with your error toast screenshot path, e.g. ![Error State](docs/error-state.png) -->
> _Placeholder: Insert screenshot showing failed `PATCH` rollback and red error toast here._

---

## License

Built as a Full-Stack Development Internship Project.
