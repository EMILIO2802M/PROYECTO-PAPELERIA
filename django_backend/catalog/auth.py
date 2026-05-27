from __future__ import annotations

from functools import wraps

from django.conf import settings
from django.core.signing import BadSignature, TimestampSigner
from django.http import JsonResponse

from .models import UserAccount


signer = TimestampSigner(salt="papeleria-session")
SESSION_MAX_AGE = 60 * 60 * 24 * 7


def create_token(user: UserAccount) -> str:
    return signer.sign(str(user.id))


def get_bearer_token(request) -> str | None:
    header = request.headers.get("Authorization", "")
    if not header.startswith("Bearer "):
        return None
    return header.removeprefix("Bearer ").strip() or None


def get_user_from_token(token: str) -> UserAccount:
    user_id = signer.unsign(token, max_age=SESSION_MAX_AGE)
    return UserAccount.objects.get(id=user_id)


def authenticated_user(request):
    token = get_bearer_token(request)
    if not token:
        raise PermissionError("No autenticado")
    try:
        return get_user_from_token(token)
    except (BadSignature, UserAccount.DoesNotExist) as exc:
        raise PermissionError("No autenticado") from exc


def require_auth(view_func):
    @wraps(view_func)
    def wrapper(request, *args, **kwargs):
        try:
            request.auth_user = authenticated_user(request)
        except PermissionError:
            return JsonResponse({"message": "No autenticado"}, status=401)
        return view_func(request, *args, **kwargs)

    return wrapper


def require_role(role: str):
    def decorator(view_func):
        @wraps(view_func)
        def wrapper(request, *args, **kwargs):
            try:
                request.auth_user = authenticated_user(request)
            except PermissionError:
                return JsonResponse({"message": "No autenticado"}, status=401)

            if request.auth_user.role != role:
                return JsonResponse({"message": "No autorizado"}, status=403)
            return view_func(request, *args, **kwargs)

        return wrapper

    return decorator
