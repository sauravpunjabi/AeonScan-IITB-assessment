from django.urls import path

from warehouse import views

urlpatterns = [
    path("health/", views.health),
    path("api/auth/login/", views.LoginView.as_view()),
    path("api/auth/logout/", views.logout),
    path("api/locations/", views.locations),
    path("api/pallets/", views.load),
    path("api/pallets/<int:pk>/unload/", views.unload),
    path("api/shuttles/", views.shuttles),
    path("api/dashboard/", views.dashboard),
    path("api/users/", views.users),
    path("api/users/<int:pk>/", views.user_detail),
]
