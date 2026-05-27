from __future__ import annotations

from django.core.management.base import BaseCommand

from catalog.models import Category, Product, UserAccount


class Command(BaseCommand):
    help = "Carga datos demo para Papeleria Central"

    def handle(self, *args, **options):
        categories = [
            ("escritura", "Escritura", "#f08a5d"),
            ("cuadernos", "Cuadernos", "#2d82c7"),
            ("arte-manualidades", "Arte y Manualidades", "#5cb85c"),
            ("geometria", "Geometria", "#8e6cff"),
            ("papel", "Papel", "#c78bd4"),
            ("oficina", "Oficina", "#f0b34a"),
            ("adhesivos", "Adhesivos", "#d84f70"),
        ]

        created_categories = {}
        for slug, name, color in categories:
            category, _ = Category.objects.update_or_create(
                slug=slug,
                defaults={"name": name, "accent_color": color},
            )
            created_categories[slug] = category

        products = [
            {"sku": "ES-LAP-BIC-16", "name": "Lapicero Bic 16 pqt", "brand": "Bic", "category": "escritura", "price": 52, "packs_per_box": 32, "stock_boxes": 2, "stock_packs": 0},
            {"sku": "CU-LIB-SCR-CH", "name": "Libreta Scribe Cuadro CH", "brand": "Scribe", "category": "cuadernos", "price": 26.5, "packs_per_box": 30, "stock_boxes": 2, "stock_packs": 0},
            {"sku": "AR-AQU-VAN-REC", "name": "Acuarela Van Gogh Rectangular", "brand": "Van Gogh", "category": "arte-manualidades", "price": 88, "packs_per_box": 288, "stock_boxes": 1, "stock_packs": 0},
            {"sku": "GE-GEO-BAC-FLEX", "name": "Juego Geometrico Baco Flexible PQN", "brand": "Baco", "category": "geometria", "price": 34, "packs_per_box": 100, "stock_boxes": 2, "stock_packs": 0},
            {"sku": "PA-HOJ-SCR-CAR", "name": "Hojas Scribe Carta Blanca", "brand": "Scribe", "category": "papel", "price": 122, "packs_per_box": 10, "stock_boxes": 2, "stock_packs": 0},
            {"sku": "OF-CLI-ACO-GRI", "name": "Clips Aco Gris", "brand": "Aco", "category": "oficina", "price": 18.5, "packs_per_box": 20, "stock_boxes": 2, "stock_packs": 0},
            {"sku": "AD-LAP-DIX-PQN", "name": "Lapiz Adhesivo Dixon PQN", "brand": "Dixon", "category": "adhesivos", "price": 31, "packs_per_box": 30, "stock_boxes": 1, "stock_packs": 0},
        ]

        for payload in products:
            Product.objects.update_or_create(
                sku=payload["sku"],
                defaults={
                    "name": payload["name"],
                    "brand": payload["brand"],
                    "category": created_categories[payload["category"]],
                    "price": payload["price"],
                    "packs_per_box": payload["packs_per_box"],
                    "stock_boxes": payload["stock_boxes"],
                    "stock_packs": payload["stock_packs"],
                },
            )

        admin, _ = UserAccount.objects.update_or_create(
            email="admin@papeleria.local",
            defaults={"name": "Administrador Demo", "role": UserAccount.ROLE_ADMIN},
        )
        admin.set_password("Admin1234!")
        admin.save(update_fields=["password_hash", "updated_at"])

        customer, _ = UserAccount.objects.update_or_create(
            email="cliente@papeleria.local",
            defaults={"name": "Cliente Demo", "role": UserAccount.ROLE_CUSTOMER},
        )
        customer.set_password("Cliente1234!")
        customer.save(update_fields=["password_hash", "updated_at"])

        self.stdout.write(self.style.SUCCESS("Datos demo cargados correctamente."))
