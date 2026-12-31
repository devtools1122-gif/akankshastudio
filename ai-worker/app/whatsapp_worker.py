from __future__ import annotations

import os

import asyncpg
import httpx


async def deliver_enrollment(enrollment_id: str) -> dict[str, str]:
    database_url = os.getenv("DATABASE_URL", "postgresql://atelier:atelier@localhost:5432/atelier")
    connection = await asyncpg.connect(database_url)
    try:
        enrollment = await connection.fetchrow(
            """
            SELECT enrollment."whatsappNumber", enrollment."driveShareLink", enrollment."guestName"
            FROM "GuestEnrollment" enrollment
            WHERE enrollment.id = $1 AND enrollment."whatsappNumber" IS NOT NULL
            """,
            enrollment_id,
        )
        if enrollment is None or not enrollment["driveShareLink"]:
            raise ValueError("Guest enrollment or gallery link is missing.")
        to = enrollment["whatsappNumber"]
        message = f"Your Akanksha Studio wedding gallery is ready: {enrollment['driveShareLink']}"
        access_token = os.getenv("WHATSAPP_ACCESS_TOKEN")
        phone_number_id = os.getenv("WHATSAPP_PHONE_NUMBER_ID")
        async with httpx.AsyncClient(timeout=15) as client:
            if access_token and phone_number_id:
                response = await client.post(
                    f"https://graph.facebook.com/v21.0/{phone_number_id}/messages",
                    headers={"Authorization": f"Bearer {access_token}"},
                    json={
                        "messaging_product": "whatsapp",
                        "to": to,
                        "type": "text",
                        "text": {"body": message},
                    },
                )
            else:
                sid = os.getenv("TWILIO_ACCOUNT_SID")
                token = os.getenv("TWILIO_AUTH_TOKEN")
                source = os.getenv("TWILIO_WHATSAPP_FROM")
                if not sid or not token or not source:
                    raise RuntimeError("WhatsApp Cloud API or Twilio WhatsApp credentials are required.")
                response = await client.post(
                    f"https://api.twilio.com/2010-04-01/Accounts/{sid}/Messages.json",
                    auth=(sid, token),
                    data={"To": f"whatsapp:{to}", "From": source, "Body": message},
                )
            response.raise_for_status()
        await connection.execute('UPDATE "GuestEnrollment" SET "whatsappStatus" = $1 WHERE id = $2', "SENT", enrollment_id)
        return {"enrollmentId": enrollment_id, "status": "SENT"}
    except Exception:
        await connection.execute('UPDATE "GuestEnrollment" SET "whatsappStatus" = $1 WHERE id = $2', "FAILED", enrollment_id)
        raise
    finally:
        await connection.close()