
from django.db import transaction
from django.shortcuts import get_object_or_404

from rest_framework import generics, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Application, ApplicationStatusHistory

from .serializers import (
    ApplicationSerializer,
    ApplicationStatusHistorySerializer,
    ApplicationStatusUpdateSerializer,
)


class ApplicationListCreateAPIView(generics.ListCreateAPIView):

    queryset = Application.objects.all()
    serializer_class = ApplicationSerializer
    permission_classes = [IsAuthenticated]


class ApplicationStatusUpdateAPIView(APIView):

    permission_classes = [IsAuthenticated]

    def patch(self, request, pk):

        application = get_object_or_404(Application, pk=pk)

        serializer = ApplicationStatusUpdateSerializer(
            data=request.data
        )
        serializer.is_valid(raise_exception=True)

        new_status = serializer.validated_data["new_status"]
        remarks = serializer.validated_data["remarks"]

        previous_status = application.application_status

        if previous_status == new_status:
            return Response(
                {"detail": "Application already has this status."},
                status=status.HTTP_400_BAD_REQUEST
            )

        with transaction.atomic():

            ApplicationStatusHistory.objects.create(
                application=application,
                previous_status=previous_status,
                new_status=new_status,
                remarks=remarks,
            )

            application.application_status = new_status
            application.save(
                update_fields=["application_status", "updated_at"]
            )

        response_serializer = ApplicationSerializer(application)

        return Response(
            response_serializer.data,
            status=status.HTTP_200_OK
        )


class ApplicationStatusHistoryListAPIView(generics.ListAPIView):

    serializer_class = ApplicationStatusHistorySerializer
    permission_classes = [IsAuthenticated]

    def get_queryset(self):

        application = get_object_or_404(
            Application,
            pk=self.kwargs["pk"]
        )

        return ApplicationStatusHistory.objects.filter(
            application=application
        ).order_by("-changed_at")
