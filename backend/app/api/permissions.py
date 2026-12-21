from typing import Annotated

from fastapi import Depends

from app.api.deps import require_roles
from app.models import Admin, AdminRole

# Read access is open to any active admin, including viewers.
# Changing business data requires admin or super_admin. Deleting is stricter (see SuperAdmin in deps).
WriteAdmin = Annotated[Admin, Depends(require_roles(AdminRole.SUPER_ADMIN, AdminRole.ADMIN))]
