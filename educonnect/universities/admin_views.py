
from rest_framework import generics
from rest_framework.permissions import IsAuthenticated

from .models import University
from .admin_serializers import AdminCreateUniversitySerializer
from .permissions import IsAdminUser


class AdminCreateUniversityAPIView(generics.CreateAPIView):
    """
    Allows authenticated Admin users to create university accounts.
    """

    queryset = University.objects.all()

    serializer_class = AdminCreateUniversitySerializer

    permission_classes = [
        IsAuthenticated,
        IsAdminUser,
    ]
