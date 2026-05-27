from django.urls import path

from . import views


urlpatterns = [
    path("health", views.health),
    path("categories", views.categories),
    path("categories/<slug:slug>/products", views.category_products),
    path("products", views.products),
    path("products/randomize-stock", views.randomize_stock),
    path("products/<uuid:product_id>", views.product_detail),
    path("auth/register", views.register),
    path("auth/login", views.login),
    path("auth/me", views.current_user),
    path("orders/checkout", views.checkout),
    path("orders/<str:order_number>", views.order_detail),
    path("orders/<str:order_number>/send-email", views.send_email),
    path("orders/<str:order_number>/send-whatsapp", views.send_whatsapp),
]
