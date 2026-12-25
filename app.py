"""
TeamPulse – Team Availability Tracker
Flask REST API and dashboard server backed by SQLite.
"""

import logging
import os
import sqlite3
from typing import Optional

from flask import Flask, jsonify, render_template, request

from database import (
    DEFAULT_DB_PATH,
    get_all_members,
    init_db,
    update_member_availability,
)

logger = logging.getLogger(__name__)
BASE_DIR = os.path.abspath(os.path.dirname(__file__))


def create_app(db_path: Optional[str] = None) -> Flask:
    """Application factory so tests can inject an isolated SQLite database."""
    app = Flask(
        __name__,
        template_folder=os.path.join(BASE_DIR, "templates"),
        static_folder=os.path.join(BASE_DIR, "static"),
    )
    app.config["DATABASE"] = db_path or DEFAULT_DB_PATH
    app.json.sort_keys = False

    # Ensure database schema and initial seed records exist on startup.
    init_db(app.config["DATABASE"])

    # ------------------------------------------------------------------
    # Frontend route
    # ------------------------------------------------------------------
    @app.route("/", methods=["GET"])
    def index():
        return render_template("index.html")

    @app.route("/favicon.ico", methods=["GET"])
    def favicon():
        return "", 204

    # ------------------------------------------------------------------
    # REST API routes
    # ------------------------------------------------------------------
    @app.route("/members", methods=["GET"])
    def list_members():
        try:
            members = get_all_members(app.config["DATABASE"])
            return jsonify({"success": True, "members": members}), 200
        except sqlite3.Error:
            logger.exception("Database error while fetching members")
            return (
                jsonify({"success": False, "error": "Database error occurred"}),
                500,
            )

    @app.route("/members/<member_id>", methods=["PATCH"])
    def patch_member(member_id: str):
        # Validate member ID strictly as a positive integer.
        if not member_id.isdigit() or int(member_id) <= 0:
            return (
                jsonify({"success": False, "error": "Invalid member ID"}),
                400,
            )

        numeric_id = int(member_id)

        # Validate JSON payload and strict boolean value.
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict):
            return (
                jsonify({"success": False, "error": "Invalid JSON body"}),
                400,
            )

        if "available" not in payload or not isinstance(payload["available"], bool):
            return (
                jsonify(
                    {
                        "success": False,
                        "error": "Availability must be true or false",
                    }
                ),
                400,
            )

        try:
            updated_member = update_member_availability(
                numeric_id,
                payload["available"],
                app.config["DATABASE"],
            )
        except sqlite3.Error:
            logger.exception("Database error while updating member %s", numeric_id)
            return (
                jsonify({"success": False, "error": "Database error occurred"}),
                500,
            )

        if updated_member is None:
            return (
                jsonify({"success": False, "error": "Member not found"}),
                404,
            )

        return jsonify({"success": True, "member": updated_member}), 200

    # ------------------------------------------------------------------
    # Clean JSON error handlers (never leak Flask tracebacks to users)
    # ------------------------------------------------------------------
    @app.errorhandler(400)
    def handle_bad_request(_err):
        return jsonify({"success": False, "error": "Bad request"}), 400

    @app.errorhandler(404)
    def handle_not_found(_err):
        if request.path.startswith("/members"):
            return jsonify({"success": False, "error": "Member not found"}), 404
        return jsonify({"success": False, "error": "Resource not found"}), 404

    @app.errorhandler(405)
    def handle_method_not_allowed(_err):
        return jsonify({"success": False, "error": "Method not allowed"}), 405

    @app.errorhandler(500)
    def handle_internal_error(_err):
        return (
            jsonify({"success": False, "error": "Internal server error"}),
            500,
        )

    return app


app = create_app()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="127.0.0.1", port=port, debug=False)
