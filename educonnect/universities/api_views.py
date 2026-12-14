from rest_framework import generics
from rest_framework.parsers import FormParser
from rest_framework.parsers import JSONParser
from rest_framework.parsers import MultiPartParser
from rest_framework.permissions import IsAuthenticated

from .models import University
from .permissions import IsActiveUniversityUser
from .serializers import UniversityProfileSerializer


class UniversityProfileAPIView(generics.RetrieveUpdateAPIView):
    serializer_class = UniversityProfileSerializer
    parser_classes = [MultiPartParser, FormParser, JSONParser]
    permission_classes = [
        IsAuthenticated,
        IsActiveUniversityUser,
    ]

    def get_queryset(self):
        return University.objects.filter(
            user=self.request.user,
            status=University.Status.ACTIVE,
        )

    def get_object(self):
        return self.get_queryset().get()
