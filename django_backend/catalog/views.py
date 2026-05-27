from __future__ import annotations

import json
import math
import os
import smtplib
import random
from decimal import Decimal
from email.message import EmailMessage

from django.db import transaction
from django.db.models import Count, Q
from django.http import JsonResponse
from django.utils import timezone

from twilio.rest import Client

from .auth import create_token, require_auth, require_role
from .models import Category, Order, OrderItem, Product, UserAccount


def parse_json(request) -> dict:
    if not request.body:
        return {}
    try:
        return json.loads(request.body.decode("utf-8"))
    except json.JSONDecodeError as exc:
        raise ValueError("Payload invalido") from exc


def as_decimal(value) -> Decimal:
    return Decimal(str(value)).quantize(Decimal("0.01"))


def as_int(value, field_name: str, minimum: int | None = None, maximum: int | None = None) -> int:
    try:
        number = int(value)
    except (TypeError, ValueError) as exc:
        raise ValueError(f"{field_name} invalido") from exc
    if minimum is not None and number < minimum:
        raise ValueError(f"{field_name} invalido")
    if maximum is not None and number > maximum:
        raise ValueError(f"{field_name} invalido")
    return number


def product_to_dict(product: Product) -> dict:
    return {
        "id": str(product.id),
        "sku": product.sku,
        "name": product.name,
        "brand": product.brand,
        "itemType": product.item_type,
        "sizeLabel": product.size_label,
        "colorLabel": product.color_label,
        "unitsPerPack": product.units_per_pack,
        "packsPerBox": product.packs_per_box,
        "stockBoxes": product.stock_boxes,
        "stockPacks": product.stock_packs,
        "stockMinimum": product.stock_minimum,
        "stockMaximum": product.stock_maximum,
        "price": float(product.price),
        "category": category_to_dict(product.category),
    }


def category_to_dict(category: Category, include_count: int | None = None) -> dict:
    data = {
        "id": str(category.id),
        "slug": category.slug,
        "name": category.name,
        "accentColor": category.accent_color,
    }
    if include_count is not None:
        data["_count"] = {"products": include_count}
    return data


def user_to_dict(user: UserAccount) -> dict:
    return {"id": str(user.id), "name": user.name, "email": user.email, "role": user.role}


def order_item_to_dict(item: OrderItem) -> dict:
    return {
        "id": str(item.id),
        "sku": item.product.sku,
        "name": item.product.name,
        "quantity": item.quantity,
        "unitPrice": float(item.unit_price),
        "subtotal": float(item.subtotal),
        "stockBoxes": item.product.stock_boxes,
        "stockPacks": item.product.stock_packs,
        "packsPerBox": item.product.packs_per_box,
    }


def order_to_dict(order: Order) -> dict:
    return {
        "id": str(order.id),
        "orderNumber": order.order_number,
        "customerName": order.customer_name,
        "customerEmail": order.customer_email,
        "customerPhone": order.customer_phone,
        "subtotal": float(order.subtotal),
        "tax": float(order.tax),
        "total": float(order.total),
        "status": order.status,
        "notes": order.notes,
        "items": [order_item_to_dict(item) for item in order.items.select_related("product")],
    }


def health(request):
    return JsonResponse({"status": "ok"})


def categories(request):
    cats = Category.objects.annotate(product_count=Count("products")).order_by("name")
    return JsonResponse([category_to_dict(cat, cat.product_count) for cat in cats], safe=False)


def category_products(request, slug: str):
    try:
        category = Category.objects.get(slug=slug)
    except Category.DoesNotExist:
        return JsonResponse({"message": "Categoria no encontrada"}, status=404)

    products = Product.objects.select_related("category").filter(category=category).order_by("name", "brand")
    return JsonResponse(
        {
            **category_to_dict(category),
            "products": [product_to_dict(product) for product in products],
        }
    )


def products(request):
    if request.method == "GET":
        search = request.GET.get("search", "").strip()
        category_slug = request.GET.get("category", "").strip()
        brand = request.GET.get("brand", "").strip()
        try:
            limit = min(max(int(request.GET.get("limit", 50)), 1), 100)
        except ValueError:
            return JsonResponse({"message": "Parametro limit invalido"}, status=400)

        queryset = Product.objects.select_related("category").all()
        if category_slug:
            queryset = queryset.filter(category__slug=category_slug)
        if brand:
            queryset = queryset.filter(brand__icontains=brand)
        if search:
            queryset = queryset.filter(
                Q(name__icontains=search) | Q(sku__icontains=search) | Q(brand__icontains=search)
            )
        queryset = queryset.order_by("name", "brand")[:limit]
        return JsonResponse([product_to_dict(product) for product in queryset], safe=False)

    if request.method == "POST":
        return create_product(request)

    return JsonResponse({"message": "Metodo no permitido"}, status=405)


def product_detail(request, product_id: str):
    if request.method == "PUT":
        return update_product(request, product_id)
    if request.method == "DELETE":
        return delete_product(request, product_id)
    return JsonResponse({"message": "Metodo no permitido"}, status=405)


@require_role("admin")
def create_product(request):
    try:
        payload = parse_json(request)
        sku = str(payload.get("sku", "")).strip()
        name = str(payload.get("name", "")).strip()
        category_slug = str(payload.get("categorySlug", "")).strip()
        brand = str(payload.get("brand", "")).strip()
        price = as_decimal(payload.get("price"))
        stock_boxes = as_int(payload.get("stockBoxes", 0), "stockBoxes", 0, 2)
        stock_packs = as_int(payload.get("stockPacks", 0), "stockPacks", 0)

        if not sku or not name or not category_slug or not brand:
            raise ValueError("Payload invalido")

        category = Category.objects.get(slug=category_slug)
        product = Product.objects.create(
            sku=sku,
            name=name,
            category=category,
            brand=brand,
            item_type=(payload.get("itemType") or None),
            size_label=(payload.get("sizeLabel") or None),
            color_label=(payload.get("colorLabel") or None),
            units_per_pack=payload.get("unitsPerPack") or None,
            packs_per_box=payload.get("packsPerBox") or None,
            price=price,
            stock_boxes=stock_boxes,
            stock_packs=stock_packs,
        )
        return JsonResponse(product_to_dict(product), status=201)
    except Category.DoesNotExist:
        return JsonResponse({"message": "Categoria no encontrada"}, status=404)
    except ValueError:
        return JsonResponse({"message": "Payload invalido"}, status=400)


@require_role("admin")
def update_product(request, product_id: str):
    try:
        product = Product.objects.select_related("category").get(id=product_id)
    except Product.DoesNotExist:
        return JsonResponse({"message": "Producto no encontrado"}, status=404)

    try:
        payload = parse_json(request)
        category_slug = str(payload.get("categorySlug", "")).strip()
        category = Category.objects.get(slug=category_slug)
        product.sku = str(payload.get("sku", "")).strip()
        product.name = str(payload.get("name", "")).strip()
        product.brand = str(payload.get("brand", "")).strip()
        product.item_type = payload.get("itemType") or None
        product.size_label = payload.get("sizeLabel") or None
        product.color_label = payload.get("colorLabel") or None
        product.units_per_pack = payload.get("unitsPerPack") or None
        product.packs_per_box = payload.get("packsPerBox") or None
        product.price = as_decimal(payload.get("price"))
        product.stock_boxes = as_int(payload.get("stockBoxes", 0), "stockBoxes", 0, 2)
        product.stock_packs = as_int(payload.get("stockPacks", 0), "stockPacks", 0)
        product.category = category

        if not product.sku or not product.name or not product.brand:
            raise ValueError("Payload invalido")

        product.save()
        product.refresh_from_db()
        return JsonResponse(product_to_dict(product))
    except Category.DoesNotExist:
        return JsonResponse({"message": "Categoria no encontrada"}, status=404)
    except ValueError:
        return JsonResponse({"message": "Payload invalido"}, status=400)


@require_role("admin")
def delete_product(request, product_id: str):
    if request.method != "DELETE":
        return JsonResponse({"message": "Metodo no permitido"}, status=405)

    deleted, _ = Product.objects.filter(id=product_id).delete()
    if not deleted:
        return JsonResponse({"message": "Producto no encontrado"}, status=404)
    return JsonResponse({}, status=204)


@require_role("admin")
def randomize_stock(request):
    try:
        min_boxes = max(0, int(request.GET.get("min", 0)))
        max_boxes = min(2, int(request.GET.get("max", 2)))
    except ValueError:
        return JsonResponse({"message": "Parametros invalidos. Usa ?min=0&max=2"}, status=400)

    if min_boxes > max_boxes:
        return JsonResponse({"message": "Parametros invalidos. Usa ?min=0&max=2"}, status=400)

    updated = []
    now = timezone.now()
    for product in Product.objects.all():
        boxes = random.randint(min_boxes, max_boxes)
        product.stock_boxes = boxes
        product.stock_packs = 0
        product.updated_at = now
        product.save(update_fields=["stock_boxes", "stock_packs", "updated_at"])
        updated.append({"sku": product.sku, "after": {"totalPacks": boxes * (product.packs_per_box or 1), "boxes": boxes, "packs": 0}})

    return JsonResponse({"success": True, "count": len(updated), "details": updated})


@require_auth
def current_user(request):
    return JsonResponse({"user": user_to_dict(request.auth_user)})


def register(request):
    if request.method != "POST":
        return JsonResponse({"message": "Metodo no permitido"}, status=405)

    try:
        payload = parse_json(request)
        name = str(payload.get("name", "")).strip()
        email = str(payload.get("email", "")).strip().lower()
        password = str(payload.get("password", "")).strip()
        role = str(payload.get("role", "customer")).strip() or "customer"
        if role not in {UserAccount.ROLE_CUSTOMER, UserAccount.ROLE_ADMIN}:
            role = UserAccount.ROLE_CUSTOMER
        if len(name) < 2 or not email or len(password) < 8:
            raise ValueError("Payload invalido")

        if UserAccount.objects.filter(email=email).exists():
            return JsonResponse({"message": "El correo ya esta registrado"}, status=409)

        user = UserAccount(name=name, email=email, role=role)
        user.set_password(password)
        user.save()
        return JsonResponse({"user": user_to_dict(user), "token": create_token(user)}, status=201)
    except ValueError:
        return JsonResponse({"message": "Payload invalido"}, status=400)


def login(request):
    if request.method != "POST":
        return JsonResponse({"message": "Metodo no permitido"}, status=405)

    try:
        payload = parse_json(request)
        email = str(payload.get("email", "")).strip().lower()
        password = str(payload.get("password", "")).strip()
        user = UserAccount.objects.get(email=email)
        if not user.check_password(password):
            return JsonResponse({"message": "Credenciales invalidas"}, status=401)
        return JsonResponse({"user": user_to_dict(user), "token": create_token(user)})
    except UserAccount.DoesNotExist:
        return JsonResponse({"message": "Credenciales invalidas"}, status=401)
    except ValueError:
        return JsonResponse({"message": "Payload invalido"}, status=400)


def checkout(request):
    if request.method != "POST":
        return JsonResponse({"error": "Metodo no permitido"}, status=405)

    try:
        payload = parse_json(request)
        customer_name = str(payload.get("customerName", "")).strip()
        customer_email = str(payload.get("customerEmail", "")).strip()
        customer_phone = str(payload.get("customerPhone") or "").strip() or None
        items = payload.get("items") or []
        if not customer_name or not customer_email or not isinstance(items, list) or not items:
            raise ValueError("Validacion fallida")

        with transaction.atomic():
            stock_issues = []
            requested_items = []
            for raw_item in items:
                product = Product.objects.select_for_update().get(id=raw_item.get("productId"))
                quantity = as_int(raw_item.get("quantity"), "quantity", 1)
                unit_price = as_decimal(raw_item.get("unitPrice"))
                available = (product.stock_boxes * (product.packs_per_box or 1)) + product.stock_packs
                if available < quantity:
                    stock_issues.append({"productId": str(product.id), "name": product.name, "available": available, "requested": quantity})
                requested_items.append((product, quantity, unit_price))

            if stock_issues:
                return JsonResponse({"error": "Stock insuficiente para algunos productos", "details": stock_issues}, status=400)

            order = Order.objects.create(
                order_number=f"ORD-{int(timezone.now().timestamp() * 1000)}",
                customer_name=customer_name,
                customer_email=customer_email,
                customer_phone=customer_phone,
                subtotal=Decimal("0.00"),
                tax=Decimal("0.00"),
                total=Decimal("0.00"),
                status="confirmed",
            )

            subtotal = Decimal("0.00")
            order_item_instances: list[OrderItem] = []
            for product, quantity, unit_price in requested_items:
                item_subtotal = (Decimal(quantity) * unit_price).quantize(Decimal("0.01"))
                subtotal += item_subtotal

                available_total = (product.stock_boxes * (product.packs_per_box or 1)) + product.stock_packs
                remaining_total = max(0, available_total - quantity)
                packs_per_box = product.packs_per_box or 1
                product.stock_boxes = remaining_total // packs_per_box
                product.stock_packs = remaining_total - (product.stock_boxes * packs_per_box)
                product.save(update_fields=["stock_boxes", "stock_packs", "updated_at"])

                order_item_instances.append(
                    OrderItem.objects.create(
                        order=order,
                        product=product,
                        quantity=quantity,
                        unit_price=unit_price,
                        subtotal=item_subtotal,
                    )
                )

            tax = (subtotal * Decimal("0.16")).quantize(Decimal("0.01"))
            total = (subtotal + tax).quantize(Decimal("0.01"))
            order.subtotal = subtotal
            order.tax = tax
            order.total = total
            order.save(update_fields=["subtotal", "tax", "total", "updated_at"])

            order.refresh_from_db()
            order_items_payload = [order_item_to_dict(item) for item in order_item_instances]

        return JsonResponse(
            {
                "success": True,
                "order": {
                    **order_to_dict(order),
                    "items": order_items_payload,
                },
                "remittanceNote": f"Orden {order.order_number} generada correctamente.",
            }
        )
    except Product.DoesNotExist:
        return JsonResponse({"error": "Producto no encontrado"}, status=404)
    except ValueError:
        return JsonResponse({"error": "Validacion fallida"}, status=400)


def order_detail(request, order_number: str):
    try:
        order = Order.objects.prefetch_related("items__product").get(order_number=order_number)
    except Order.DoesNotExist:
        return JsonResponse({"error": "Orden no encontrada"}, status=404)

    return JsonResponse(order_to_dict(order))


def send_email(request, order_number: str):
    if request.method != "POST":
        return JsonResponse({"error": "Metodo no permitido"}, status=405)

    try:
        payload = parse_json(request)
        recipient = str(payload.get("email", "")).strip()
        if not recipient:
            return JsonResponse({"error": "Email requerido"}, status=400)

        order = Order.objects.prefetch_related("items__product").get(order_number=order_number)
        smtp_host = os.getenv("SMTP_HOST", "").strip()
        smtp_port = int(os.getenv("SMTP_PORT", "0") or 0)
        smtp_user = os.getenv("SMTP_USER", "").strip()
        smtp_pass = os.getenv("SMTP_PASS", "").strip()

        if not smtp_host or not smtp_port or not smtp_user or not smtp_pass:
            return JsonResponse({"error": "SMTP no configurado"}, status=400)

        message = EmailMessage()
        message["Subject"] = f"Nota de venta {order.order_number}"
        message["From"] = smtp_user
        message["To"] = recipient
        message.set_content(
            f"Orden: {order.order_number}\nCliente: {order.customer_name}\nTotal: ${float(order.total):.2f}\n\nGracias por su compra."
        )

        with smtplib.SMTP(smtp_host, smtp_port) as server:
            if os.getenv("SMTP_USE_TLS", "true").lower() in {"1", "true", "yes", "on"}:
                server.starttls()
            server.login(smtp_user, smtp_pass)
            server.send_message(message)

        return JsonResponse({"success": True, "message": "Nota enviada por email"})
    except Order.DoesNotExist:
        return JsonResponse({"error": "Orden no encontrada"}, status=404)
    except Exception as exc:
        return JsonResponse({"error": "Error enviando por email", "details": str(exc)}, status=500)


def send_whatsapp(request, order_number: str):
    if request.method != "POST":
        return JsonResponse({"error": "Metodo no permitido"}, status=405)

    try:
        payload = parse_json(request)
        phone = str(payload.get("phone", "")).strip()
        if not phone:
            return JsonResponse({"error": "Telefono requerido"}, status=400)

        order = Order.objects.prefetch_related("items__product").get(order_number=order_number)
        sid = os.getenv("TWILIO_ACCOUNT_SID", "").strip()
        token = os.getenv("TWILIO_AUTH_TOKEN", "").strip()
        from_number = os.getenv("TWILIO_WHATSAPP_FROM", "").strip()

        if not sid or not token or not from_number:
            return JsonResponse({"error": "Twilio no configurado"}, status=400)

        client = Client(sid, token)
        body = f"Papeleria Central - Orden {order.order_number} - Total ${float(order.total):.2f}"
        client.messages.create(from_=from_number, to=phone, body=body)
        return JsonResponse({"success": True, "message": "Nota enviada por WhatsApp"})
    except Order.DoesNotExist:
        return JsonResponse({"error": "Orden no encontrada"}, status=404)
    except Exception as exc:
        return JsonResponse({"error": "Error enviando por WhatsApp", "details": str(exc)}, status=500)
