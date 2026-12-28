from django.urls import reverse

from rest_framework import serializers

from .models import AthleteProfile, User


class AvatarSerializerMixin:
    def get_avatar_url(self, obj):
        if not obj.avatar:
            return None

        url = reverse(
            "accounts:public-athlete-avatar",
            kwargs={
                "username": obj.user.username,
            },
        )

        version = obj.avatar.name.rsplit("/", 1)[-1]

        return f"{url}?v={version}"


class AthleteProfileSerializer(
    AvatarSerializerMixin,
    serializers.ModelSerializer,
):
    avatar_url = serializers.SerializerMethodField()

    class Meta:
        model = AthleteProfile
        fields = (
            "avatar_url",
            "bio",
            "is_public",
            "show_past_races",
            "show_future_races",
            "show_records",
            "show_statistics",
            "onboarding_completed",
        )
        read_only_fields = (
            "avatar_url",
            "onboarding_completed",
        )


class UserSerializer(serializers.ModelSerializer):
    athlete_profile = AthleteProfileSerializer(read_only=True)

    class Meta:
        model = User
        fields = (
            "id",
            "username",
            "first_name",
            "last_name",
            "email",
            "is_staff",
            "athlete_profile",
        )
        read_only_fields = fields


class UserUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = (
            "first_name",
            "last_name",
            "email",
        )


class PasswordChangeSerializer(serializers.Serializer):
    current_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )
    new_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )
    confirm_password = serializers.CharField(
        write_only=True,
        trim_whitespace=False,
    )

    def validate(self, attrs):
        from django.contrib.auth.password_validation import validate_password

        user = self.context["request"].user

        if not user.check_password(attrs["current_password"]):
            raise serializers.ValidationError({
                "current_password": "Неверный текущий пароль."
            })

        if attrs["new_password"] != attrs["confirm_password"]:
            raise serializers.ValidationError({
                "confirm_password": "Пароли не совпадают."
            })

        validate_password(attrs["new_password"], user=user)

        return attrs


class PublicAthleteSerializer(
    AvatarSerializerMixin,
    serializers.ModelSerializer,
):
    username = serializers.CharField(
        source="user.username",
        read_only=True,
    )
    first_name = serializers.CharField(
        source="user.first_name",
        read_only=True,
    )
    last_name = serializers.CharField(
        source="user.last_name",
        read_only=True,
    )
    avatar_url = serializers.SerializerMethodField()
    common_races = serializers.SerializerMethodField()

    def get_common_races(self, obj):
        return self.context.get("common_races", {}).get(obj.user_id, [])

    class Meta:
        model = AthleteProfile
        fields = (
            "common_races",
            "username",
            "first_name",
            "last_name",
            "avatar_url",
            "bio",
            "show_past_races",
            "show_future_races",
            "show_records",
            "show_statistics",
        )
        read_only_fields = fields
