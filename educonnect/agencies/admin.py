from django.contrib import admin

from .models import Agency
from .models import AgencyMember

admin.site.register(Agency)
admin.site.register(AgencyMember)
