from django.urls import path

from . import views

urlpatterns = [
    path("send", views.send),
    path("webhooks/prawnwire", views.webhook),
]
